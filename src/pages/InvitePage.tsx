import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Beer, Users } from "lucide-react";
import { toast } from "sonner";

interface Project {
  id: string;
  name: string;
  status: string;
}

export default function InvitePage() {
  const { projectId } = useParams();
  const { user, loading: authLoading } = useAuth();
  const [project, setProject] = useState<Project | null>(null);
  const [joining, setJoining] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!authLoading && projectId) {
      loadProject();
    }
  }, [projectId, authLoading]);

  useEffect(() => {
    if (user && project) {
      checkParticipation();
    }
  }, [user, project]);

  const loadProject = async () => {
    const { data, error } = await supabase
      .from("projects")
      .select("*")
      .eq("id", projectId)
      .single();

    if (error) {
      toast.error("Project not found");
      console.error(error);
    } else {
      setProject(data);
    }
  };

  const checkParticipation = async () => {
    if (!user || !projectId) return;

    const { data } = await supabase
      .from("participants")
      .select("*")
      .eq("project_id", projectId)
      .eq("user_id", user.id)
      .single();

    if (data) {
      navigate(`/project/${projectId}`);
    }
  };

  const handleJoin = async () => {
    if (!user || !projectId) return;

    setJoining(true);
    try {
      const { error } = await supabase
        .from("participants")
        .insert({
          project_id: projectId,
          user_id: user.id,
          progress: 0,
        });

      if (error) throw error;

      toast.success("Joined challenge!");
      navigate(`/project/${projectId}`);
    } catch (error: any) {
      toast.error(error.message || "Failed to join");
      console.error(error);
    } finally {
      setJoining(false);
    }
  };

  if (authLoading || !project) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background bg-gradient-dark p-4">
        <Card className="max-w-md w-full p-8 bg-card text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-primary mb-4">
            <Users className="w-8 h-8 text-primary-foreground" />
          </div>
          <h1 className="text-2xl font-bold text-card-foreground mb-2">
            You're Invited!
          </h1>
          <p className="text-muted-foreground mb-6">
            Join <span className="font-semibold text-foreground">{project.name}</span> challenge
          </p>
          <Button
            onClick={() => navigate(`/login?redirect=/invite/${projectId}`)}
            className="w-full h-12 text-lg font-semibold bg-gradient-primary"
          >
            Sign In to Join
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background bg-gradient-dark p-4">
      <Card className="max-w-md w-full p-8 bg-card text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-primary mb-4">
          <Beer className="w-8 h-8 text-primary-foreground" />
        </div>
        <h1 className="text-2xl font-bold text-card-foreground mb-2">Join Challenge</h1>
        <p className="text-xl text-foreground mb-2">{project.name}</p>
        <p className="text-muted-foreground mb-6">
          Complete 12 pints, upload photos, and unlock others' progress!
        </p>
        <Button
          onClick={handleJoin}
          disabled={joining || project.status === "completed"}
          className="w-full h-12 text-lg font-semibold bg-gradient-primary"
        >
          {joining ? "Joining..." : project.status === "completed" ? "Challenge Ended" : "Join Challenge"}
        </Button>
      </Card>
    </div>
  );
}
