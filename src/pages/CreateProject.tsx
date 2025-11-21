import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { ArrowLeft, Beer } from "lucide-react";
import { toast } from "sonner";
import { PROJECT_DURATION_HOURS, getRandomPrompts } from "@/lib/constants";

export default function CreateProject() {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) return;

    setLoading(true);

    try {
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + PROJECT_DURATION_HOURS);

      // Generate random prompts for this project
      const randomPrompts = getRandomPrompts(12);

      const { data: project, error: projectError } = await supabase
        .from("projects")
        .insert({
          name: name.trim(),
          creator_id: user.id,
          expires_at: expiresAt.toISOString(),
          status: "active",
          prompts: randomPrompts,
        })
        .select()
        .single();

      if (projectError) throw projectError;

      const { error: participantError } = await supabase
        .from("participants")
        .insert({
          project_id: project.id,
          user_id: user.id,
          progress: 0,
        });

      if (participantError) throw participantError;

      toast.success("Challenge created!");
      navigate(`/project/${project.id}`);
    } catch (error: any) {
      toast.error(error.message || "Failed to create challenge");
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background bg-gradient-dark p-6">
      <div className="max-w-2xl mx-auto">
        <Button
          variant="outline"
          onClick={() => navigate("/")}
          className="mb-6"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back
        </Button>

        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-primary mb-4">
            <Beer className="w-8 h-8 text-primary-foreground" />
          </div>
          <h1 className="text-3xl font-bold text-foreground mb-2">Create Challenge</h1>
          <p className="text-muted-foreground">Start a new 12-pint challenge with friends</p>
        </div>

        <Card className="p-8 bg-card">
          <form onSubmit={handleCreate} className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-card-foreground mb-2">
                Challenge Name
              </label>
              <Input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Friday Night Challenge"
                className="h-12 text-lg"
                required
              />
            </div>

            <div className="bg-muted/50 rounded-lg p-4">
              <h3 className="font-semibold text-card-foreground mb-2">Challenge Rules</h3>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li>• Complete 12 pints within 24 hours</li>
                <li>• Upload a photo for each pint</li>
                <li>• Answer funny prompts</li>
                <li>• Unlock others' photos as you progress</li>
                <li>• Challenge auto-completes after 24 hours</li>
              </ul>
            </div>

            <Button
              type="submit"
              disabled={loading || !name.trim()}
              className="w-full h-12 text-lg font-semibold bg-gradient-primary hover:opacity-90 transition-opacity"
            >
              {loading ? "Creating..." : "Create Challenge"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
