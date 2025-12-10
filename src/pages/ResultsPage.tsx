import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ArrowLeft, Trophy, Beer, Medal, Share2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";

interface Participant {
  user_id: string;
  progress: number;
  profiles: {
    display_name: string;
    avatar_url: string;
  };
}

interface PintSlot {
  id: string;
  user_id: string;
  slot_number: number;
  photo_url: string;
  answer: string;
  profiles: {
    display_name: string;
  };
  cheersCount?: number;
  commentsCount?: number;
}

interface Project {
  id: string;
  name: string;
  prompts: string[];
}

export default function ResultsPage() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [project, setProject] = useState<Project | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [allSlots, setAllSlots] = useState<PintSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [isMember, setIsMember] = useState(false);

  useEffect(() => {
    loadResults();
  }, [projectId, user]);

  const loadResults = async () => {
    const { data: projectData, error: projError } = await supabase
      .from("projects")
      .select("id, name, prompts")
      .eq("id", projectId)
      .single();

    const { data: participantData, error: pError } = await supabase
      .from("participants")
      .select(`
        user_id,
        progress,
        profiles (
          display_name,
          avatar_url
        )
      `)
      .eq("project_id", projectId)
      .order("progress", { ascending: false });

    const { data: slotsData, error: sError } = await supabase
      .from("pint_slots")
      .select(`
        *,
        profiles (
          display_name
        )
      `)
      .eq("project_id", projectId)
      .order("slot_number", { ascending: true });

    if (projError || pError || sError) {
      toast.error("Failed to load results");
      console.error(projError || pError || sError);
    } else {
      setProject(projectData as unknown as Project);
      setParticipants(participantData || []);

      // Load cheers and comments counts for all slots
      if (slotsData && slotsData.length > 0) {
        const slotIds = slotsData.map(slot => slot.id);

        // Load cheers counts
        const { data: cheersData } = await supabase
          .from("pint_cheers" as any)
          .select("pint_slot_id")
          .in("pint_slot_id", slotIds);

        // Load comments counts
        const { data: commentsData } = await supabase
          .from("pint_comments" as any)
          .select("pint_slot_id")
          .in("pint_slot_id", slotIds);

        // Count cheers and comments per slot
        const cheersCountMap = new Map<string, number>();
        const commentsCountMap = new Map<string, number>();

        cheersData?.forEach((cheer: any) => {
          const count = cheersCountMap.get(cheer.pint_slot_id) || 0;
          cheersCountMap.set(cheer.pint_slot_id, count + 1);
        });

        commentsData?.forEach((comment: any) => {
          const count = commentsCountMap.get(comment.pint_slot_id) || 0;
          commentsCountMap.set(comment.pint_slot_id, count + 1);
        });

        // Add counts to slots
        const slotsWithCounts = slotsData.map((slot: any) => ({
          ...slot,
          cheersCount: cheersCountMap.get(slot.id) || 0,
          commentsCount: commentsCountMap.get(slot.id) || 0,
        }));

        setAllSlots(slotsWithCounts);
      } else {
        setAllSlots([]);
      }

      // Check if current user is a member by checking participantData
      if (user && participantData) {
        const isUserMember = participantData.some(
          (p: Participant) => p.user_id === user.id
        );
        setIsMember(isUserMember);
      } else {
        setIsMember(false);
      }
    }
    setLoading(false);
  };

  const handleShare = async () => {
    const resultsUrl = `${window.location.origin}/project/${projectId}/results`;
    const shareData = {
      title: project?.name ? `${project.name} - Final Results` : "Challenge Results",
      text: "Check out the final results of this challenge!",
      url: resultsUrl,
    };

    try {
      // Try Web Share API first
      if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
        await navigator.share(shareData);
        return;
      }

      // Fallback to clipboard copy
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(resultsUrl);
        toast.success("Results link copied!");
        return;
      }

      // Fallback method for older browsers
      const textArea = document.createElement("textarea");
      textArea.value = resultsUrl;
      textArea.style.position = "fixed";
      textArea.style.left = "-999999px";
      textArea.style.top = "-999999px";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();

      try {
        const successful = document.execCommand('copy');
        if (successful) {
          toast.success("Results link copied!");
        } else {
          throw new Error("Copy command failed");
        }
      } finally {
        document.body.removeChild(textArea);
      }
    } catch (error: any) {
      // User cancelled share or error occurred
      if (error.name === 'AbortError') {
        return; // User cancelled, don't show error
      }
      console.error("Share failed:", error);
      // Try clipboard as last resort
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(resultsUrl);
          toast.success("Results link copied!");
        } else {
          toast.error("Share not available. Here's the link:");
          setTimeout(() => {
            prompt("Copy this results link:", resultsUrl);
          }, 100);
        }
      } catch (clipboardError) {
        toast.error("Share not available. Here's the link:");
        setTimeout(() => {
          prompt("Copy this results link:", resultsUrl);
        }, 100);
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent"></div>
      </div>
    );
  }

  const getMedalIcon = (index: number) => {
    if (index === 0) return <Trophy className="w-8 h-8 text-primary" />;
    if (index === 1) return <Medal className="w-8 h-8 text-gray-400" />;
    if (index === 2) return <Medal className="w-8 h-8 text-amber-700" />;
    return <Beer className="w-8 h-8 text-muted-foreground" />;
  };

  return (
    <div className="min-h-screen p-4 md:p-6">
      <div className="max-w-6xl mx-auto">
        {isMember && (
          <div className="flex items-center justify-between mb-6">
            <Button
              variant="outline"
              onClick={() => navigate(`/project/${projectId}`)}
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Challenge
            </Button>
            <Button
              variant="outline"
              onClick={handleShare}
            >
              <Share2 className="w-4 h-4 mr-2" />
              Share Results
            </Button>
          </div>
        )}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-primary mb-4">
            <Trophy className="w-8 h-8 text-primary-foreground" />
          </div>
          <h1 className="text-3xl font-bold text-foreground mb-2">Final Results</h1>
          <p className="text-muted-foreground">Challenge completed!</p>
        </div>

        <Card className="p-8 bg-card mb-8">
          <h2 className="text-2xl font-bold text-card-foreground mb-6">Leaderboard</h2>
          <div className="space-y-4">
            {participants.map((p, index) => (
              <div
                key={p.user_id}
                className={`flex items-center gap-4 p-4 rounded-lg ${index === 0
                  ? "bg-gradient-primary/20 border-2 border-primary"
                  : "bg-muted/30"
                  }`}
              >
                <div className="flex-shrink-0">{getMedalIcon(index)}</div>
                <div className="w-12 h-12 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-lg">
                  {p.profiles.display_name?.[0] || "?"}
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-card-foreground text-lg">
                    {p.profiles.display_name}
                  </p>
                  <p className="text-sm text-muted-foreground">{p.progress} / 12 pints</p>
                </div>
                <div className="text-3xl font-bold text-primary">#{index + 1}</div>
              </div>
            ))}
          </div>
        </Card>

        <h2 className="text-2xl font-bold text-foreground mb-6">Photo Gallery</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {(() => {
            // Group slots by slot_number
            const slotsByNumber = new Map<number, PintSlot[]>();
            allSlots.forEach((slot) => {
              if (!slotsByNumber.has(slot.slot_number)) {
                slotsByNumber.set(slot.slot_number, []);
              }
              slotsByNumber.get(slot.slot_number)?.push(slot);
            });

            // Sort slot numbers
            const sortedSlotNumbers = Array.from(slotsByNumber.keys()).sort((a, b) => a - b);

            // Create array of cards (question cards + photo cards)
            const cards: JSX.Element[] = [];

            sortedSlotNumbers.forEach((slotNumber) => {
              const slotsForThisNumber = slotsByNumber.get(slotNumber) || [];
              const prompt = project?.prompts?.[slotNumber - 1] || "Mystery prompt";

              // Add question card
              cards.push(
                <Card
                  key={`question-${slotNumber}`}
                  className="p-6 bg-gradient-primary/10 border-2 border-primary/30 flex flex-col justify-center items-center text-center"
                >
                  <div className="w-12 h-12 rounded-full bg-primary/20 flex items-center justify-center mb-3">
                    <Beer className="w-6 h-6 text-primary" />
                  </div>
                  <p className="text-sm font-semibold text-primary mb-2">
                    Pint #{slotNumber}
                  </p>
                  <p className="text-sm font-bold text-card-foreground leading-tight">
                    {prompt}
                  </p>
                </Card>
              );

              // Add photo cards
              slotsForThisNumber.forEach((slot) => {
                cards.push(
                  <Card
                    key={slot.id}
                    className={`overflow-hidden bg-card ${isMember
                      ? "cursor-pointer hover:shadow-lg transition-shadow"
                      : ""
                      }`}
                    onClick={
                      isMember
                        ? () => navigate(`/project/${projectId}/slot/${slot.slot_number}`)
                        : undefined
                    }
                  >
                    <img
                      src={slot.photo_url}
                      alt={`Pint ${slot.slot_number}`}
                      className="w-full h-48 object-cover"
                    />
                    <div className="p-3">
                      <p className="text-xs font-semibold text-card-foreground">
                        {slot.profiles.display_name}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                        {slot.answer}
                      </p>
                      <div className="flex items-center gap-3 mt-2 pt-2 border-t border-muted/30">
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Beer className="w-3 h-3" />
                          <span>{slot.cheersCount || 0}</span>
                        </div>
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <MessageCircle className="w-3 h-3" />
                          <span>{slot.commentsCount || 0}</span>
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              });
            });

            return cards;
          })()}
        </div>
      </div>
    </div>
  );
}
