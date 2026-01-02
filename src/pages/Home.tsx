import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Beer, Plus, Clock, Users, LogOut } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";

interface Project {
  id: string;
  name: string;
  created_at: string;
  expires_at: string;
  participants: { count: number }[];
}

export default function Home() {
  const { user, signOut } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  // Handle OAuth redirect
  useEffect(() => {
    if (user) {
      const storedRedirect = localStorage.getItem('auth_redirect');
      if (storedRedirect) {
        localStorage.removeItem('auth_redirect');
        navigate(storedRedirect);
        return;
      }
    }
  }, [user, navigate]);

  useEffect(() => {
    loadProjects();
  }, [user]);

  const loadProjects = async () => {
    if (!user) return;

    const { data: participantData, error } = await supabase
      .from("participants")
      .select(`
        project_id,
        projects (
          id,
          name,
          created_at,
          expires_at,
          participants (count)
        )
      `)
      .eq("user_id", user.id);

    if (error) {
      toast.error("Failed to load projects");
      console.error(error);
    } else {
      const projects = participantData
        ?.map((p: any) => p.projects)
        .filter(Boolean) as Project[];
      setProjects(projects.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) || []);
    }
    setLoading(false);
  };

  const getTimeRemaining = (expiresAt: string) => {
    const now = new Date();
    const expiry = new Date(expiresAt);
    return expiry > now ? formatDistanceToNow(expiry, { addSuffix: true }) : "Completed";
  };

  const getStatus = (expiresAt: string) => {
    const now = new Date();
    const expiry = new Date(expiresAt);
    return expiry > now ? "Active" : "Done";
  };

  return (
    <div className="">
      <div className="max-w-4xl mx-auto p-6">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-gradient-primary flex items-center justify-center">
              <img src="/images/flower.png" alt="Flower" className="w-8 h-8" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-foreground">Cheers12</h1>
              <p className="text-muted-foreground text-sm">Welcome, {user?.user_metadata?.name}</p>
            </div>
          </div>
          <Button variant="outline" onClick={signOut}>
            <LogOut className="w-4 h-4" />
            Sign Out
          </Button>
        </div>

        <Button
          onClick={() => navigate("/create")}
          className="w-full h-16 text-lg font-semibold bg-gradient-primary hover:opacity-90 transition-opacity mb-8"
        >
          <Plus className="w-6 h-6 mr-2" />
          Create New Challenge
        </Button>

        <div>
          <h2 className="text-2xl font-bold text-foreground mb-4">Your Challenges</h2>

          {loading ? (
            <div className="text-center py-12">
              <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent"></div>
            </div>
          ) : projects.length === 0 ? (
            <Card className="p-12 text-center bg-card">
              <Beer className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-xl font-semibold text-card-foreground mb-2">No challenges yet</h3>
              <p className="text-muted-foreground">Create your first 12-pint challenge!</p>
            </Card>
          ) : (
            <div className="grid gap-4">
              {projects.map((project) => (
                <Card
                  key={project.id}
                  className="p-6 bg-card hover:bg-muted/50 transition-colors cursor-pointer"
                  onClick={() => navigate(`/project/${project.id}`)}
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-start justify-between">
                      <h3 className="text-xl font-semibold text-card-foreground mb-2">
                        {project.name}
                      </h3>
                      <div
                        className={`px-3 py-1 rounded-full text-sm font-medium ${getStatus(project.expires_at) === "Done"
                          ? "bg-primary/20 text-primary"
                          : "bg-muted text-muted-foreground"
                          }`}
                      >
                        {getStatus(project.expires_at)}
                      </div>
                    </div>

                    <div className="flex gap-4 text-sm text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4" />
                        {project.participants[0]?.count || 0} participants
                      </div>
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4" />
                        {getTimeRemaining(project.expires_at)}
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
