import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Beer, Camera } from "lucide-react";
import { PintInteraction } from "@/components/PintInteraction";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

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
  const location = useLocation();
  const [slots, setSlots] = useState<PintSlot[]>([]);
  const [mySlot, setMySlot] = useState<PintSlot | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [prompt, setPrompt] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const slotNum = parseInt(slotNumber || "1");

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        await Promise.all([loadProject(), loadSlots()]);
      } catch (error) {
        console.error("Error loading data:", error);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [projectId, slotNumber, user]);

  const loadProject = async () => {
    const { data, error } = await supabase
      .from("projects")
      .select("prompts")
      .eq("id", projectId)
      .single();

    if (error) {
      console.error(error);
      setPrompt("Mystery prompt");
    } else {
      const prompts = (data as any).prompts as string[];
      setPrompt(prompts?.[slotNum - 1] || "Mystery prompt");
    }
  };

  // location state에서 사진 받아오기
  useEffect(() => {
    if (location.state?.photoFile) {
      const file = location.state.photoFile as File;
      setPhoto(file);
      
      // 미리보기 생성
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
      
      // state 초기화
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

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
      const file = e.target.files[0];
      setPhoto(file);

      // 미리보기 생성
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePhotoClick = () => {
    fileInputRef.current?.click();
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

      const { data: slotData, error: slotError } = await supabase
        .from("pint_slots")
        .insert({
          project_id: projectId,
          user_id: user.id,
          slot_number: slotNum,
          photo_url: publicUrl,
          answer: answer.trim(),
        })
        .select()
        .single();

      if (slotError) throw slotError;

      // Notify all participants about new post
      const { data: participants } = await supabase
        .from("participants")
        .select("user_id")
        .eq("project_id", projectId);

      if (participants && slotData) {
        const notifications = participants
          .filter(p => p.user_id !== user.id)
          .map(p => ({
            recipient_id: p.user_id,
            sender_id: user.id,
            type: 'new_post',
            project_id: projectId,
            slot_id: slotData.id,
            read: false
          }));

        if (notifications.length > 0) {
          await supabase.from("notifications" as any).insert(notifications);
        }
      }

      const { error: progressError } = await supabase
        .from("participants")
        .update({ progress: slotNum })
        .eq("project_id", projectId)
        .eq("user_id", user.id)
        .lt("progress", slotNum);

      if (progressError) throw progressError;

      toast.success(`🍺 Pint #${slotNum} completed!`);
      navigate(`/project/${projectId}`, { state: { pintCompleted: true } });
    } catch (error: any) {
      toast.error(error.message || "Failed to submit. Please try again.");
      console.error(error);
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen p-4 md:p-6">
      <div className="max-w-4xl mx-auto">
        <Button
          variant="outline"
          onClick={() => navigate(-1)}
          className="mb-6"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back
        </Button>

        <div className="text-center mb-6 md:mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-primary mb-4">
            <img src="/images/flower.png" alt="Flower" className="w-12 h-12" />
          </div>
          <h1 className="text-3xl md:text-4xl font-bold text-foreground mb-3">Pint #{slotNum}</h1>
        </div>

        {!mySlot ? (
          <Card className="p-6 md:p-8 bg-card mb-8">
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* 사진 선택 영역 */}
              <div>
                <Input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoChange}
                  className="hidden"
                />

                {!photoPreview ? (
                  <div
                    onClick={handlePhotoClick}
                    className="w-full aspect-square max-h-[400px] border-4 border-dashed border-primary/50 rounded-lg flex flex-col items-center justify-center cursor-pointer hover:border-primary transition-colors bg-muted/20"
                  >
                    <Camera className="w-20 h-20 text-primary mb-4" />
                    <p className="text-xl font-semibold text-foreground mb-2">Take Photo</p>
                    <p className="text-sm text-muted-foreground">Tap to open camera</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="relative">
                      <img
                        src={photoPreview}
                        alt="Preview"
                        className="w-full aspect-square max-h-[400px] object-cover rounded-lg"
                      />
                      <Button
                        type="button"
                        onClick={handlePhotoClick}
                        variant="secondary"
                        className="absolute bottom-4 right-4"
                        size="sm"
                      >
                        <Camera className="w-4 h-4 mr-2" />
                        Retake
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* 답변 입력 (사진 선택 후에만 표시) */}
              {photoPreview && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-card-foreground mb-2">
                      Your Answer
                    </label>
                    <Textarea
                      value={answer}
                      onChange={(e) => setAnswer(e.target.value)}
                      placeholder={prompt}
                      rows={4}
                      required
                      className="text-base"
                      autoFocus
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={uploading || !photo || !answer.trim()}
                    className="w-full h-14 text-lg font-semibold bg-gradient-primary hover:opacity-90"
                  >
                    {uploading ? "Uploading..." : `Complete Pint #${slotNum}`}
                  </Button>
                </>
              )}
            </form>
          </Card>
        ) : (
          <Card className="p-6 md:p-8 bg-card mb-8">
            <img
              src={mySlot.photo_url}
              alt="Your photo"
              className="w-full aspect-square max-h-[400px] object-cover rounded-lg mb-4"
            />

            <div className="flex items-center gap-2 mb-4">
              <p className="text-base md:text-lg font-medium text-muted-foreground italic">"{prompt}"</p>
            </div>
            <div className="bg-muted/50 rounded-lg p-4">
              <p className="text-sm text-muted-foreground mb-1">Your Answer:</p>
              <p className="text-foreground text-base">{mySlot.answer}</p>
            </div>

            <PintInteraction
              pintId={mySlot.id}
              currentUser={user}
              slotOwnerId={mySlot.user_id}
              projectId={projectId || ""}
            />
          </Card>
        )}

        {mySlot && (
          <>
            <h2 className="text-2xl font-bold text-foreground mb-4">Other Submissions</h2>
            {slots.filter((s) => s.user_id !== user?.id).length === 0 ? (
              <Card className="p-12 text-center bg-card">
                <Beer className="w-16 h-16 text-muted-foreground mx-auto mb-4 opacity-50" />
                <p className="text-lg text-muted-foreground">No other submissions yet</p>
                <p className="text-sm text-muted-foreground mt-2">
                  When your friends complete this pint, their submissions will appear here!
                </p>
              </Card>
            ) : (
              <div className="grid md:grid-cols-2 gap-4 md:gap-6">
                {slots
                  .filter((s) => s.user_id !== user?.id)
                  .map((slot) => (
                    <Card key={slot.id} className="p-4 md:p-6 bg-card">
                      <div className="flex items-center gap-3 mb-4">
                        <Avatar>
                          <AvatarImage src={slot.profiles.avatar_url} />
                          <AvatarFallback>
                            {slot.profiles.display_name?.[0]?.toUpperCase() || "?"}
                          </AvatarFallback>
                        </Avatar>
                        <p className="font-semibold text-card-foreground">
                          {slot.profiles.display_name}
                        </p>
                      </div>
                      <img
                        src={slot.photo_url}
                        alt="Submission"
                        className="w-full aspect-square object-cover rounded-lg mb-3"
                      />
                      <div className="bg-muted/30 rounded-lg p-3">
                        <p className="text-sm text-foreground">{slot.answer}</p>
                      </div>

                      <PintInteraction
                        pintId={slot.id}
                        currentUser={user}
                        slotOwnerId={slot.user_id}
                        projectId={projectId || ""}
                      />
                    </Card>
                  ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
