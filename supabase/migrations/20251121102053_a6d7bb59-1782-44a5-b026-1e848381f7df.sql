-- Create profiles table
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  display_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Create projects table
CREATE TABLE public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  creator_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  UNIQUE(id)
);

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

-- Create participants table
CREATE TABLE public.participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  progress INTEGER DEFAULT 0 CHECK (progress >= 0 AND progress <= 12),
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(project_id, user_id)
);

ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;

-- Create pint_slots table
CREATE TABLE public.pint_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  slot_number INTEGER NOT NULL CHECK (slot_number >= 1 AND slot_number <= 12),
  photo_url TEXT,
  answer TEXT,
  submitted_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(project_id, user_id, slot_number)
);

ALTER TABLE public.pint_slots ENABLE ROW LEVEL SECURITY;

-- Create storage bucket for pint photos
INSERT INTO storage.buckets (id, name, public) 
VALUES ('pint-photos', 'pint-photos', true);

-- RLS Policies for profiles
CREATE POLICY "Users can view all profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id);

-- RLS Policies for projects
CREATE POLICY "Users can view projects they participate in"
  ON public.projects FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.participants
      WHERE participants.project_id = projects.id
      AND participants.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can create projects"
  ON public.projects FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = creator_id);

-- RLS Policies for participants
CREATE POLICY "Users can view participants in their projects"
  ON public.participants FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.participants p
      WHERE p.project_id = participants.project_id
      AND p.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can join projects"
  ON public.participants FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own participation"
  ON public.participants FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id);

-- RLS Policies for pint_slots
CREATE POLICY "Users can view slots based on progress"
  ON public.pint_slots FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.participants
      WHERE participants.project_id = pint_slots.project_id
      AND participants.user_id = auth.uid()
      AND pint_slots.slot_number <= participants.progress
    )
  );

CREATE POLICY "Users can create their own slots"
  ON public.pint_slots FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Storage policies for pint photos
CREATE POLICY "Anyone can view pint photos"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'pint-photos');

CREATE POLICY "Authenticated users can upload pint photos"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'pint-photos');

-- Function to handle new user signups
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.email),
    NEW.raw_user_meta_data->>'avatar_url'
  );
  RETURN NEW;
END;
$$;

-- Trigger for new user creation
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Function to auto-complete projects after 24h
CREATE OR REPLACE FUNCTION public.complete_expired_projects()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.projects
  SET status = 'completed'
  WHERE status = 'active'
  AND expires_at < NOW();
END;
$$;