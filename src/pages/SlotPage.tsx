import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Upload, Beer } from "lucide-react";
import { toast } from "sonner";
import { PINT_PROMPTS } from "@/lib/constants";

interface PintSlot {
  id: string;
  user_id: string;
  photo_url: string;
  answer: string;
  profiles: {
    display_name: string;
    avatar_url: string;
  };
}

export default function SlotPage() {
  const { projectId, slotNumber } = useParams();
  const { user } = useAuth();
  const [slots, setSlots] = useState<PintSlot[]>([]);
  const [mySlot, setMySlot] = useState<PintSlot | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const navigate = useNavigate();

  const slotNum = parseInt(slotNumber || "1");
  const prompt = PINT_PROMPTS[slotNum - 1];

  useEffect(() => {
    loadSlots();
  }, [projectId, slotNumber, user]);

  const loadSlots = async () => {
    const { data, error } = await supabase
      .from("pint_slots")
      .select(`
        *,
        profiles (
          display_name,
          avatar_url
        )
      `)
      .eq("project_id", projectId)
      .eq("slot_number", slotNum);

    if (error) {
      console.error(error);
    } else {
      setSlots(data || []);
      const mine = data?.find((s: any) => s.user_id === user?.id);
      setMySlot(mine || null);
      if (mine) {
        setAnswer(mine.answer || "");
      }
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setPhoto(e.target.files[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !photo || !answer.trim()) {
      toast.error("Please upload a photo and answer the prompt");
      return;
    }

    setUploading(true);

    try {
      const fileExt = photo.name.split(".").pop();
      const fileName = `${user.id}/${projectId}/${slotNum}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("pint-photos")
        .upload(fileName, photo, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from("pint-photos")
        .getPublicUrl(fileName);

      const { error: slotError } = await supabase
        .from("pint_slots")
        .insert({
          project_id: projectId,
          user_id: user.id,
          slot_number: slotNum,
          photo_url: publicUrl,
          answer: answer.trim(),
        });

      if (slotError) throw slotError;

      const { error: progressError } = await supabase
        .from("participants")
        .update({ progress: slotNum })
        .eq("project_id", projectId)
        .eq("user_id", user.id)
        .lt("progress", slotNum);

      if (progressError) throw progressError;

      toast.success(`Pint #${slotNum} completed!`);
      navigate(`/project/${projectId}`);
    } catch (error: any) {
      toast.error(error.message || "Failed to submit");
      console.error(error);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background bg-gradient-dark p-4 md:p-6">
      <div className="max-w-4xl mx-auto">
        <Button
          variant="outline"
          onClick={() => navigate(`/project/${projectId}`)}
          className="mb-6"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Challenge
        </Button>

        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-primary mb-4">
            <Beer className="w-8 h-8 text-primary-foreground" />
          </div>
          <h1 className="text-3xl font-bold text-foreground mb-2">Pint #{slotNum}</h1>
          <p className="text-xl text-muted-foreground">{prompt}</p>
        </div>

        {!mySlot ? (
          <Card className="p-8 bg-card mb-8">
            <form onSubmit={handleSubmit} className="space-y-6">
              <div>
                <label className="block text-sm font-medium text-card-foreground mb-2">
                  Upload Photo
                </label>
                <Input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-card-foreground mb-2">
                  Your Answer
                </label>
                <Textarea
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Share your thoughts..."
                  rows={4}
                  required
                />
              </div>

              <Button
                type="submit"
                disabled={uploading || !photo || !answer.trim()}
                className="w-full h-12 text-lg font-semibold bg-gradient-primary hover:opacity-90"
              >
                {uploading ? "Uploading..." : "Submit"}
              </Button>
            </form>
          </Card>
        ) : (
          <Card className="p-8 bg-card mb-8">
            <h2 className="text-xl font-semibold text-card-foreground mb-4">Your Submission</h2>
            <img
              src={mySlot.photo_url}
              alt="Your photo"
              className="w-full h-64 object-cover rounded-lg mb-4"
            />
            <p className="text-muted-foreground">{mySlot.answer}</p>
          </Card>
        )}

        <h2 className="text-2xl font-bold text-foreground mb-4">Other Submissions</h2>
        <div className="grid md:grid-cols-2 gap-6">
          {slots
            .filter((s) => s.user_id !== user?.id)
            .map((slot) => (
              <Card key={slot.id} className="p-6 bg-card">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">
                    {slot.profiles.display_name?.[0] || "?"}
                  </div>
                  <p className="font-semibold text-card-foreground">
                    {slot.profiles.display_name}
                  </p>
                </div>
                <img
                  src={slot.photo_url}
                  alt="Submission"
                  className="w-full h-48 object-cover rounded-lg mb-3"
                />
                <p className="text-sm text-muted-foreground">{slot.answer}</p>
              </Card>
            ))}
        </div>
      </div>
    </div>
  );
}
