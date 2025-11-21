import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ArrowLeft, Beer, Share2, Trophy, Clock, Lock } from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { PINT_PROMPTS } from "@/lib/constants";

interface Project {
  id: string;
  name: string;
  created_at: string;
  expires_at: string;
  status: string;
}

interface Participant {
  user_id: string;
  progress: number;
  profiles: {
    display_name: string;
    avatar_url: string;
  };
}

export default function ProjectDashboard() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const [project, setProject] = useState<Project | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [myProgress, setMyProgress] = useState(0);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    loadProject();
    loadParticipants();
  }, [projectId, user]);

  const loadProject = async () => {
    const { data, error } = await supabase
      .from("projects")
      .select("*")
      .eq("id", projectId)
      .single();

    if (error) {
      toast.error("Failed to load project");
      console.error(error);
    } else {
      setProject(data);
    }
    setLoading(false);
  };

  const loadParticipants = async () => {
    const { data, error } = await supabase
      .from("participants")
      .select(`
        user_id,
        progress,
        profiles (
          display_name,
          avatar_url
        )
      `)
      .eq("project_id", projectId);

    if (error) {
      console.error(error);
    } else {
      setParticipants(data || []);
      const me = data?.find((p: any) => p.user_id === user?.id);
      setMyProgress(me?.progress || 0);
    }
  };

  const handleShare = async () => {
    const inviteUrl = `${window.location.origin}/invite/${projectId}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast.success("Invite link copied!");
    } catch {
      toast.error("Failed to copy link");
    }
  };

  const handleSlotClick = (slotNumber: number) => {
    if (slotNumber <= myProgress + 1) {
      navigate(`/project/${projectId}/slot/${slotNumber}`);
    } else {
      toast.error("Complete previous pints first!");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent"></div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-foreground">Project not found</p>
      </div>
    );
  }

  const isExpired = new Date(project.expires_at) < new Date();
  const timeRemaining = isExpired
    ? "Completed"
    : formatDistanceToNow(new Date(project.expires_at), { addSuffix: true });

  return (
    <div className="min-h-screen bg-background bg-gradient-dark p-4 md:p-6">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <Button variant="outline" onClick={() => navigate("/")}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back
          </Button>
          {project.status === "completed" && (
            <Button
              onClick={() => navigate(`/project/${projectId}/results`)}
              className="bg-gradient-primary"
            >
              <Trophy className="w-4 h-4 mr-2" />
              View Results
            </Button>
          )}
        </div>

        <div className="grid md:grid-cols-[1fr_300px] gap-6 mb-6">
          <Card className="p-6 bg-card">
            <h1 className="text-2xl font-bold text-card-foreground mb-2">{project.name}</h1>
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              <div className="flex items-center gap-1">
                <Clock className="w-4 h-4" />
                {timeRemaining}
              </div>
              <div className="flex items-center gap-1">
                <Beer className="w-4 h-4" />
                {myProgress} / 12 pints
              </div>
            </div>
          </Card>

          <Card className="p-6 bg-card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-card-foreground">Participants</h2>
              <Button size="sm" onClick={handleShare} variant="outline">
                <Share2 className="w-4 h-4" />
              </Button>
            </div>
            <div className="space-y-2">
              {participants.map((p) => (
                <div key={p.user_id} className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">
                    {p.profiles.display_name?.[0] || "?"}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-card-foreground">
                      {p.profiles.display_name}
                    </p>
                    <p className="text-xs text-muted-foreground">{p.progress} / 12</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 12 }, (_, i) => i + 1).map((slotNumber) => {
            const isCompleted = slotNumber <= myProgress;
            const isNext = slotNumber === myProgress + 1;
            const isLocked = slotNumber > myProgress + 1;

            return (
              <Card
                key={slotNumber}
                onClick={() => handleSlotClick(slotNumber)}
                className={`p-6 text-center cursor-pointer transition-all ${
                  isCompleted
                    ? "bg-primary/20 border-primary"
                    : isNext
                    ? "bg-card hover:bg-muted/50 shadow-glow"
                    : "bg-muted/30 opacity-50 cursor-not-allowed"
                }`}
              >
                <div className="flex flex-col items-center gap-3">
                  {isLocked ? (
                    <Lock className="w-8 h-8 text-muted-foreground" />
                  ) : (
                    <Beer
                      className={`w-8 h-8 ${
                        isCompleted ? "text-primary" : "text-foreground"
                      }`}
                    />
                  )}
                  <div>
                    <p className="text-2xl font-bold text-foreground">#{slotNumber}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {PINT_PROMPTS[slotNumber - 1]}
                    </p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}
