import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ArrowLeft, Trophy, Beer, Medal } from "lucide-react";
import { toast } from "sonner";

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
}

export default function ResultsPage() {
  const { projectId } = useParams();
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [allSlots, setAllSlots] = useState<PintSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    loadResults();
  }, [projectId]);

  const loadResults = async () => {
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

    if (pError || sError) {
      toast.error("Failed to load results");
      console.error(pError || sError);
    } else {
      setParticipants(participantData || []);
      setAllSlots(slotsData || []);
    }
    setLoading(false);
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
    <div className="min-h-screen bg-background bg-gradient-dark p-4 md:p-6">
      <div className="max-w-6xl mx-auto">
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
                className={`flex items-center gap-4 p-4 rounded-lg ${
                  index === 0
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
          {allSlots.map((slot) => (
            <Card key={slot.id} className="overflow-hidden bg-card">
              <img
                src={slot.photo_url}
                alt={`Pint ${slot.slot_number}`}
                className="w-full h-48 object-cover"
              />
              <div className="p-3">
                <p className="text-xs font-semibold text-card-foreground">
                  {slot.profiles.display_name} - Pint #{slot.slot_number}
                </p>
                <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                  {slot.answer}
                </p>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
