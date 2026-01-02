import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ArrowLeft, Beer, Share2, Trophy, Clock, Lock, Edit, Trash2, MoreVertical, X } from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import confetti from "canvas-confetti";
import { Notifications } from "@/components/Notifications";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";

interface Project {
  id: string;
  name: string;
  creator_id: string;
  created_at: string;
  expires_at: string;
  prompts: string[];
}

interface Participant {
  user_id: string;
  progress: number;
  profiles: {
    display_name: string;
    avatar_url: string;
  };
}

interface SlotSubmission {
  slot_number: number;
  photo_url: string | null;
  user_id: string;
  submitted_at: string | null;
  profiles: {
    display_name: string;
    avatar_url: string | null;
  };
}

export default function ProjectDashboard() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const [project, setProject] = useState<Project | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [myProgress, setMyProgress] = useState(0);
  const [loading, setLoading] = useState(true);
  const [slotSubmissions, setSlotSubmissions] = useState<Map<number, SlotSubmission[]>>(new Map());
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [removeParticipantDialogOpen, setRemoveParticipantDialogOpen] = useState(false);
  const [participantToRemove, setParticipantToRemove] = useState<Participant | null>(null);
  const [editedName, setEditedName] = useState("");
  const [updating, setUpdating] = useState(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const [celebrationImage, setCelebrationImage] = useState("");
  const [pendingSlotNumber, setPendingSlotNumber] = useState<number | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  
  // iOS 감지
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || 
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // 안드로이드 감지
  const isAndroid = /Android/.test(navigator.userAgent);

  useEffect(() => {
    loadProject();
    loadParticipants();
    loadSlotSubmissions();
  }, [projectId, user]);

  useEffect(() => {
    if (location.state?.pintCompleted) {
      triggerCelebration();
      // Clear the state to prevent re-triggering
      window.history.replaceState({}, document.title);
    }
  }, [location]);

  const triggerCelebration = () => {
    // Trigger confetti
    const duration = 1000;
    const end = Date.now() + duration;
    const colors = ['#8b181d', '#6f0f11', '#e6be9a'];

    (function frame() {
      if (Math.random() < 0.2) {
        confetti({
          particleCount: 3,
          angle: 60,
          spread: 20,
          origin: { x: 0 },
          colors: colors,
          startVelocity: 45,
          gravity: 1,
          scalar: 0.8,
        });
      }

      if (Math.random() < 0.2) {
        confetti({
          particleCount: 1,
          angle: 120,
          spread: 20,
          origin: { x: 1 },
          colors: colors,
          startVelocity: 45,
          gravity: 1,
          scalar: 0.6,
        });
      }

      if (Date.now() < end) {
        requestAnimationFrame(frame);
      }
    }());

    // Show random Santa
    const santaCount = 6; // Assuming 6 santa images
    const randomNum = Math.floor(Math.random() * santaCount) + 1;
    setCelebrationImage(`/images/santa-${randomNum}.png`);
    setShowCelebration(true);

    setTimeout(() => {
      setShowCelebration(false);
    }, 4000);
  };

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
      setProject({
        ...data,
        prompts: (data as any).prompts || []
      });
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

  const loadSlotSubmissions = async () => {
    const { data, error } = await supabase
      .from("pint_slots")
      .select(`
        slot_number,
        photo_url,
        user_id,
        submitted_at,
        profiles (
          display_name,
          avatar_url
        )
      `)
      .eq("project_id", projectId)
      .order("submitted_at", { ascending: false });

    if (error) {
      console.error(error);
    } else {
      // Group submissions by slot_number
      const submissionMap = new Map<number, SlotSubmission[]>();
      data?.forEach((submission: any) => {
        const slotNum = submission.slot_number;
        if (!submissionMap.has(slotNum)) {
          submissionMap.set(slotNum, []);
        }
        submissionMap.get(slotNum)?.push(submission);
      });
      setSlotSubmissions(submissionMap);
    }
  };

  const handleShare = async () => {
    if (isExpired) {
      toast.error("This challenge is completed!");
      return;
    }
    const inviteUrl = `${window.location.origin}/invite/${projectId}`;
    const shareData = {
      title: project?.name ? `Join ${project.name}` : "Join Challenge",
      url: inviteUrl,
    };

    try {
      // Try Web Share API first
      if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
        await navigator.share(shareData);
        return;
      }

      // Fallback to clipboard copy
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(inviteUrl);
        toast.success("Invite link copied!");
        return;
      }

      // Fallback method for older browsers
      const textArea = document.createElement("textarea");
      textArea.value = inviteUrl;
      textArea.style.position = "fixed";
      textArea.style.left = "-999999px";
      textArea.style.top = "-999999px";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();

      try {
        const successful = document.execCommand('copy');
        if (successful) {
          toast.success("Invite link copied!");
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
          await navigator.clipboard.writeText(inviteUrl);
          toast.success("Invite link copied!");
        } else {
          toast.error("Share not available. Here's the link:");
          setTimeout(() => {
            prompt("Copy this invitation link:", inviteUrl);
          }, 100);
        }
      } catch (clipboardError) {
        toast.error("Share not available. Here's the link:");
        setTimeout(() => {
          prompt("Copy this invitation link:", inviteUrl);
        }, 100);
      }
    }
  };

  const handleSlotClick = (slotNumber: number) => {
    if (isExpired) {
      toast.error("This challenge is completed!");
      return;
    }
    if (slotNumber <= myProgress + 1) {
      // 먼저 카메라 열기
      setPendingSlotNumber(slotNumber);
      if (cameraInputRef.current) {
        cameraInputRef.current.click();
      }
    } else {
      toast.error("Complete previous pints first!");
    }
  };

  const handlePhotoTaken = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0] && pendingSlotNumber) {
      const file = e.target.files[0];
      // 사진을 찍은 후에만 SlotPage로 이동
      navigate(`/project/${projectId}/slot/${pendingSlotNumber}`, {
        state: { photoFile: file }
      });
      setPendingSlotNumber(null);
      // input 초기화
      e.target.value = '';
    }
  };

  const handleEditClick = () => {
    if (project) {
      setEditedName(project.name);
      setEditDialogOpen(true);
    }
  };

  const handleEditSave = async () => {
    if (!editedName.trim() || !project) return;

    setUpdating(true);
    try {
      const { error } = await supabase
        .from("projects")
        .update({ name: editedName.trim() })
        .eq("id", projectId)
        .eq("creator_id", user?.id);

      if (error) throw error;

      setProject({ ...project, name: editedName.trim() });
      setEditDialogOpen(false);
      toast.success("Project name updated!");
    } catch (error: any) {
      toast.error(error.message || "Failed to update project");
      console.error(error);
    } finally {
      setUpdating(false);
    }
  };

  const handleDeleteConfirm = async () => {
    setUpdating(true);
    try {
      const { error } = await supabase
        .from("projects")
        .delete()
        .eq("id", projectId)
        .eq("creator_id", user?.id);

      if (error) throw error;

      toast.success("Project deleted!");
      navigate("/");
    } catch (error: any) {
      toast.error(error.message || "Failed to delete project");
      console.error(error);
    } finally {
      setUpdating(false);
      setDeleteDialogOpen(false);
    }
  };

  const handleRemoveParticipant = (participant: Participant) => {
    setParticipantToRemove(participant);
    setRemoveParticipantDialogOpen(true);
  };

  const handleRemoveParticipantConfirm = async () => {
    if (!participantToRemove) return;

    setUpdating(true);
    try {
      const { error } = await supabase
        .from("participants")
        .delete()
        .eq("project_id", projectId)
        .eq("user_id", participantToRemove.user_id);

      if (error) throw error;

      toast.success("Participant removed!");
      await loadParticipants();
    } catch (error: any) {
      toast.error(error.message || "Failed to remove participant");
      console.error(error);
    } finally {
      setUpdating(false);
      setRemoveParticipantDialogOpen(false);
      setParticipantToRemove(null);
    }
  };

  const handleCheersClick = () => {
    const nextSlot = myProgress + 1;
    if (nextSlot <= totalSlots) {
      setPendingSlotNumber(nextSlot);
      if (cameraInputRef.current) {
        cameraInputRef.current.click();
      }
    } else {
      toast.error("You've completed all pints! 🎉");
    }
  };

  const isOwner = project?.creator_id === user?.id;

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

  const totalSlots = project.prompts.length;

  return (
    <div className="min-h-screen p-4 md:p-6">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <Button variant="outline" onClick={() => navigate("/")}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back
          </Button>
          <div className="flex items-center gap-2">
            <Notifications />
            {(myProgress === totalSlots || isExpired) && (
              <Button
                onClick={() => navigate(`/project/${projectId}/results`)}
                className="bg-gradient-primary"
              >
                <Trophy className="w-4 h-4 mr-2" />
                View Results
              </Button>
            )}
          </div>
        </div>

        <Card className="p-6 bg-card mb-6">
          <div className="flex items-center justify-between mb-2">
            <h1 className="text-2xl font-bold text-card-foreground">{project.name}</h1>
            {isOwner && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon">
                    <MoreVertical className="w-5 h-5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={handleEditClick}>
                    <Edit className="w-4 h-4 mr-2" />
                    Edit Name
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setDeleteDialogOpen(true)}
                    className="text-destructive"
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    Delete Project
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>

          <div className="flex items-center gap-4 text-sm text-muted-foreground mb-4">
            <div className="flex items-center gap-1">
              <Clock className="w-4 h-4" />
              {timeRemaining}
            </div>
            <div className="flex items-center gap-1">
              <Beer className="w-4 h-4" />
              {myProgress} / {totalSlots} pints
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-4 border-t">
            <div className="flex flex-wrap gap-2">
              {participants.map((p) => (
                <div
                  key={p.user_id}
                  className="relative group"
                  title={`${p.profiles.display_name} - ${p.progress}/${totalSlots}`}
                >
                  {p.profiles.avatar_url ? (
                    <img
                      src={p.profiles.avatar_url}
                      alt={p.profiles.display_name}
                      className="w-10 h-10 rounded-full object-cover border-2 border-primary/20"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">
                      {p.profiles.display_name?.[0] || "?"}
                    </div>
                  )}
                  <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-background border-2 border-card flex items-center justify-center text-xs font-bold text-primary">
                    {p.progress}
                  </div>
                  {isOwner && p.user_id !== user?.id && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveParticipant(p);
                      }}
                      className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-destructive text-destructive-foreground opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                      title="Remove participant"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <Button size="sm" onClick={handleShare} variant="outline" className="h-8 px-2">
              <Share2 className="w-4 h-4" />
            </Button>
          </div>
        </Card>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 mb-24">
          {Array.from({ length: totalSlots }, (_, i) => i + 1).map((slotNumber) => {
            const isCompleted = slotNumber <= myProgress;
            const isNext = slotNumber === myProgress + 1;
            const isLocked = slotNumber > myProgress + 1;
            const submissions = slotSubmissions.get(slotNumber) || [];

            // Get user's own submission for background
            const mySubmission = submissions.find(s => s.user_id === user?.id);
            const backgroundImage = mySubmission?.photo_url;

            // Find participants whose last completed slot is this slot number
            const participantsAtThisSlot = participants.filter(
              p => p.user_id !== user?.id && p.progress === slotNumber
            );

            return (
              <Card
                key={slotNumber}
                onClick={() => handleSlotClick(slotNumber)}
                className={`relative p-6 text-center cursor-pointer transition-all overflow-hidden ${isCompleted
                  ? "bg-primary/20 border-primary"
                  : isNext
                    ? "bg-card hover:bg-muted/50 shadow-glow"
                    : "bg-muted/30 opacity-50 cursor-not-allowed"
                  }`}
                style={
                  backgroundImage
                    ? {
                      backgroundImage: `linear-gradient(rgba(0, 0, 0, 0.4), rgba(0, 0, 0, 0.4)), url(${backgroundImage})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }
                    : undefined
                }
              >
                <div className="flex flex-col items-center gap-3 relative z-10">
                  {isLocked ? (
                    <Lock className="w-8 h-8 text-muted-foreground" />
                  ) : (
                    <Beer
                      className={`w-8 h-8 ${isCompleted ? "text-primary" : "text-foreground"
                        }`}
                    />
                  )}
                  <div>
                    <p className={`text-2xl font-bold ${backgroundImage ? "text-white" : "text-foreground"}`}>
                      #{slotNumber}
                    </p>
                    <p className={`text-xs mt-1 ${backgroundImage ? "text-white/80" : "text-muted-foreground"}`}>
                      {project.prompts?.[slotNumber - 1] || "Mystery prompt"}
                    </p>
                  </div>
                </div>

                {/* Show profiles of participants whose last completed slot is this one */}
                {participantsAtThisSlot.length > 0 && (
                  <div className="absolute bottom-2 right-2 z-20 flex -space-x-2">
                    {participantsAtThisSlot.slice(0, 3).map((participant, index) => (
                      <div
                        key={participant.user_id}
                        className="relative"
                        style={{ zIndex: 20 + index }}
                        title={`${participant.profiles.display_name} - ${participant.progress}/${totalSlots} pints`}
                      >
                        {participant.profiles.avatar_url ? (
                          <img
                            src={participant.profiles.avatar_url}
                            alt={participant.profiles.display_name}
                            className="w-8 h-8 rounded-full object-cover border-2 border-white shadow-lg"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-primary/80 flex items-center justify-center text-white font-bold text-xs border-2 border-white shadow-lg">
                            {participant.profiles.display_name?.[0] || "?"}
                          </div>
                        )}
                      </div>
                    ))}
                    {participantsAtThisSlot.length > 3 && (
                      <div
                        className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-foreground font-bold text-xs border-2 border-white shadow-lg"
                        title={`+${participantsAtThisSlot.length - 3} more`}
                      >
                        +{participantsAtThisSlot.length - 3}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </div>

      {/* Edit Name Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Project Name</DialogTitle>
            <DialogDescription>
              Change the name of your challenge
            </DialogDescription>
          </DialogHeader>
          <Input
            value={editedName}
            onChange={(e) => setEditedName(e.target.value)}
            placeholder="Project name"
            className="mt-4"
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setEditDialogOpen(false)}
              disabled={updating}
            >
              Cancel
            </Button>
            <Button
              onClick={handleEditSave}
              disabled={updating || !editedName.trim()}
            >
              {updating ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this project and all its data including photos and submissions. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={updating}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              disabled={updating}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {updating ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Remove Participant Confirmation Dialog */}
      <AlertDialog open={removeParticipantDialogOpen} onOpenChange={setRemoveParticipantDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Participant?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove <strong>{participantToRemove?.profiles.display_name}</strong> from this challenge? Their progress and submissions will be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={updating}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRemoveParticipantConfirm}
              disabled={updating}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {updating ? "Removing..." : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Fixed Cheers Button - Register Next Pint */}
      {(myProgress < totalSlots) && !isExpired && (
        <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 z-50">
          <Button
            onClick={handleCheersClick}
            size="lg"
            className="bg-gradient-primary shadow-lg hover:shadow-xl transition-all h-14 px-4 text-lg font-bold"
          >
            <Beer className="w-6 h-6" />
            Cheers!
          </Button>
        </div>
      )}

      {/* Celebration Overlay */}
      {showCelebration && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center pointer-events-none bg-black/20 backdrop-blur-sm transition-all duration-500">
          <div className="relative flex flex-col items-center animate-celebration">
            <div className="text-4xl md:text-6xl font-bold text-white mb-2 drop-shadow-[0_0_15px_rgba(255,215,0,0.5)] font-serif">
              Cheers! 🍻
            </div>
            <img
              src={celebrationImage}
              alt="Santa Celebration"
              className="w-64 h-64 md:w-80 md:h-80 object-contain"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
        </div>
      )}

      {/* Hidden camera input for slot clicks */}
      <Input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handlePhotoTaken}
        className="hidden"
      />
    </div>
  );
}
