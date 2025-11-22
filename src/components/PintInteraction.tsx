import { useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
    Beer,
    MessageCircle,
    Send,
    MoreHorizontal,
    Edit2,
    Trash2,
    X
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { BubbleBeerAnimation } from "@/components/BubbleBeerAnimation";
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

interface Comment {
    id: string;
    user_id: string;
    content: string;
    created_at: string;
    updated_at: string | null;
    profiles: {
        display_name: string;
        avatar_url: string | null;
    };
}

interface PintInteractionProps {
    pintId: string;
    currentUser: any;
    slotOwnerId: string;
    projectId: string;
}

export function PintInteraction({ pintId, currentUser, slotOwnerId, projectId }: PintInteractionProps) {
    const [cheersCount, setCheersCount] = useState(0);
    const [hasCheered, setHasCheered] = useState(false);
    const [comments, setComments] = useState<Comment[]>([]);
    const [showComments, setShowComments] = useState(false);
    const [newComment, setNewComment] = useState("");
    const [submittingComment, setSubmittingComment] = useState(false);
    const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
    const [editContent, setEditContent] = useState("");
    const [deleteCommentId, setDeleteCommentId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [animationTrigger, setAnimationTrigger] = useState(false);
    const [clickPosition, setClickPosition] = useState({ x: 0, y: 0 });
    const buttonRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        loadInteractions();
    }, [pintId, currentUser]);

    const loadInteractions = async () => {
        setLoading(true);
        try {
            // Load Cheers
            const { count, error: cheersError } = await supabase
                .from("pint_cheers" as any)
                .select("*", { count: "exact", head: true })
                .eq("pint_slot_id", pintId);

            if (cheersError) console.error("Error loading cheers count:", cheersError);
            else setCheersCount(count || 0);

            if (currentUser) {
                const { data: myCheer, error: myCheerError } = await supabase
                    .from("pint_cheers" as any)
                    .select("id")
                    .eq("pint_slot_id", pintId)
                    .eq("user_id", currentUser.id)
                    .maybeSingle();

                if (myCheerError) console.error("Error checking my cheer:", myCheerError);
                else setHasCheered(!!myCheer);
            }

            // Load Comments
            const { data: commentsData, error: commentsError } = await supabase
                .from("pint_comments" as any)
                .select(`
          id,
          user_id,
          content,
          created_at,
          updated_at,
          profiles (
            display_name,
            avatar_url
          )
        `)
                .eq("pint_slot_id", pintId)
                .order("created_at", { ascending: true });

            if (commentsError) console.error("Error loading comments:", commentsError);
            else setComments((commentsData as any) || []);

        } catch (error) {
            console.error("Error loading interactions:", error);
        } finally {
            setLoading(false);
        }
    };

    const handleToggleCheers = async (e: React.MouseEvent) => {
        if (!currentUser) return;

        // Optimistic update
        const previousHasCheered = hasCheered;
        const previousCount = cheersCount;

        if (!previousHasCheered) {
            // Trigger animation only on adding cheer
            const rect = e.currentTarget.getBoundingClientRect();
            setClickPosition({
                x: rect.left + 20,
                y: rect.top
            });
            setAnimationTrigger(true);
            // Reset trigger after short delay to allow re-triggering
            setTimeout(() => setAnimationTrigger(false), 100);
        }

        setHasCheered(!previousHasCheered);
        setCheersCount(previousHasCheered ? previousCount - 1 : previousCount + 1);

        try {
            if (previousHasCheered) {
                // Remove cheer
                const { error } = await supabase
                    .from("pint_cheers" as any)
                    .delete()
                    .eq("pint_slot_id", pintId)
                    .eq("user_id", currentUser.id);

                if (error) throw error;
            } else {
                // Add cheer
                const { error } = await supabase
                    .from("pint_cheers" as any)
                    .insert({
                        pint_slot_id: pintId,
                        user_id: currentUser.id
                    });

                if (error) throw error;

                // Create notification if cheering someone else's pint
                if (slotOwnerId && currentUser.id !== slotOwnerId) {
                    await supabase.from("notifications" as any).insert({
                        recipient_id: slotOwnerId,
                        sender_id: currentUser.id,
                        type: 'like',
                        project_id: projectId,
                        slot_id: pintId,
                    });
                }
            }
        } catch (error) {
            console.error("Error toggling cheers:", error);
            // Revert on error
            setHasCheered(previousHasCheered);
            setCheersCount(previousCount);
            toast.error("Failed to update cheers");
        }
    };

    const handleSubmitComment = async () => {
        if (!newComment.trim() || !currentUser) return;

        setSubmittingComment(true);
        try {
            const { data, error } = await supabase
                .from("pint_comments" as any)
                .insert({
                    pint_slot_id: pintId,
                    user_id: currentUser.id,
                    content: newComment.trim()
                })
                .select(`
          id,
          user_id,
          content,
          created_at,
          updated_at,
          profiles (
            display_name,
            avatar_url
          )
        `)
                .single();

            if (error) throw error;

            setComments([...comments, data as any]);
            setNewComment("");
            toast.success("Comment added!");

            // Create notification if commenting on someone else's pint
            if (slotOwnerId && currentUser.id !== slotOwnerId) {
                await supabase.from("notifications" as any).insert({
                    recipient_id: slotOwnerId,
                    sender_id: currentUser.id,
                    type: 'comment',
                    project_id: projectId,
                    slot_id: pintId,
                    read: false
                });
            }
        } catch (error) {
            console.error("Error adding comment:", error);
            toast.error("Failed to add comment");
        } finally {
            setSubmittingComment(false);
        }
    };

    const startEditing = (comment: Comment) => {
        setEditingCommentId(comment.id);
        setEditContent(comment.content);
    };

    const cancelEditing = () => {
        setEditingCommentId(null);
        setEditContent("");
    };

    const handleUpdateComment = async () => {
        if (!editingCommentId || !editContent.trim()) return;

        try {
            const { error } = await supabase
                .from("pint_comments" as any)
                .update({
                    content: editContent.trim(),
                    updated_at: new Date().toISOString()
                })
                .eq("id", editingCommentId);

            if (error) throw error;

            setComments(comments.map(c =>
                c.id === editingCommentId
                    ? { ...c, content: editContent.trim(), updated_at: new Date().toISOString() }
                    : c
            ));
            setEditingCommentId(null);
            setEditContent("");
            toast.success("Comment updated!");
        } catch (error) {
            console.error("Error updating comment:", error);
            toast.error("Failed to update comment");
        }
    };

    const handleDeleteComment = async () => {
        if (!deleteCommentId) return;

        try {
            const { error } = await supabase
                .from("pint_comments" as any)
                .delete()
                .eq("id", deleteCommentId);

            if (error) throw error;

            setComments(comments.filter(c => c.id !== deleteCommentId));
            toast.success("Comment deleted!");
        } catch (error) {
            console.error("Error deleting comment:", error);
            toast.error("Failed to delete comment");
        } finally {
            setDeleteCommentId(null);
        }
    };

    if (loading && !comments.length && cheersCount === 0) {
        return <div className="animate-pulse h-8 bg-muted rounded w-full mt-2"></div>;
    }

    return (
        <div className="mt-3">
            <BubbleBeerAnimation
                trigger={animationTrigger}
                x={clickPosition.x}
                y={clickPosition.y}
            />
            <div className="flex items-center gap-4">
                <Button
                    ref={buttonRef}
                    variant="ghost"
                    size="sm"
                    onClick={handleToggleCheers}
                    className={`flex items-center gap-1.5 px-2 hover:bg-transparent ${hasCheered ? "text-primary hover:text-primary" : "text-muted-foreground hover:text-foreground"
                        }`}
                >
                    <Beer className={`w-5 h-5 ${hasCheered ? "fill-current" : ""}`} />
                    <span className="text-sm font-medium">{cheersCount || "Cheers"}</span>
                </Button>

                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowComments(!showComments)}
                    className={`flex items-center gap-1.5 px-2 hover:bg-transparent ${showComments ? "text-primary" : "text-muted-foreground hover:text-foreground"
                        }`}
                >
                    <MessageCircle className="w-5 h-5" />
                    <span className="text-sm font-medium">{comments.length || "Comment"}</span>
                </Button>
            </div>

            {showComments && (
                <div className="animate-in fade-in slide-in-from-top-2 duration-200 mt-3">
                    {/* Comments List */}
                    <div className="space-y-4 mb-4 pl-1">
                        {comments.map((comment) => (
                            <div key={comment.id} className="flex gap-3 group">
                                {comment.profiles.avatar_url ? (
                                    <img
                                        src={comment.profiles.avatar_url}
                                        alt={comment.profiles.display_name}
                                        className="w-8 h-8 rounded-full object-cover flex-shrink-0"
                                    />
                                ) : (
                                    <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-xs flex-shrink-0">
                                        {comment.profiles.display_name?.[0] || "?"}
                                    </div>
                                )}

                                <div className="flex-1 min-w-0">
                                    <div className="bg-muted/30 rounded-2xl px-3 py-2 rounded-tl-none">
                                        <div className="flex items-center justify-between gap-2 mb-1 pr-2">
                                            <span className="text-sm font-semibold text-foreground">
                                                {comment.profiles.display_name}
                                            </span>
                                            {currentUser?.id === comment.user_id && (
                                                <DropdownMenu>
                                                    <DropdownMenuTrigger asChild>
                                                        <Button variant="ghost" size="icon" className="h-6 w-6 -mr-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                            <MoreHorizontal className="w-3 h-3" />
                                                        </Button>
                                                    </DropdownMenuTrigger>
                                                    <DropdownMenuContent align="end">
                                                        <DropdownMenuItem onClick={() => startEditing(comment)}>
                                                            <Edit2 className="w-3 h-3 mr-2" />
                                                            Edit
                                                        </DropdownMenuItem>
                                                        <DropdownMenuItem
                                                            className="text-destructive"
                                                            onClick={() => setDeleteCommentId(comment.id)}
                                                        >
                                                            <Trash2 className="w-3 h-3 mr-2" />
                                                            Delete
                                                        </DropdownMenuItem>
                                                    </DropdownMenuContent>
                                                </DropdownMenu>
                                            )}
                                        </div>

                                        {editingCommentId === comment.id ? (
                                            <div className="mt-1">
                                                <Textarea
                                                    value={editContent}
                                                    onChange={(e) => setEditContent(e.target.value)}
                                                    className="min-h-[60px] text-sm mb-2"
                                                    autoFocus
                                                />
                                                <div className="flex justify-end gap-2">
                                                    <Button size="sm" variant="ghost" onClick={cancelEditing} className="h-7 px-2">
                                                        Cancel
                                                    </Button>
                                                    <Button size="sm" onClick={handleUpdateComment} className="h-7 px-2">
                                                        Save
                                                    </Button>
                                                </div>
                                            </div>
                                        ) : (
                                            <p className="text-sm text-foreground break-words whitespace-pre-wrap">
                                                {comment.content}
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2 mt-1 ml-2">
                                        <span className="text-xs text-muted-foreground">
                                            {formatDistanceToNow(new Date(comment.created_at), { addSuffix: true })}
                                        </span>
                                        {comment.updated_at && (
                                            <span className="text-xs text-muted-foreground/60">(edited)</span>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* New Comment Input */}
                    <div className="flex gap-2 items-center">
                        <div className="flex-1">
                            <Textarea
                                value={newComment}
                                onChange={(e) => setNewComment(e.target.value)}
                                placeholder="Add a comment..."
                                className="min-h-[40px] max-h-[100px] py-2 text-sm resize-none"
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault();
                                        handleSubmitComment();
                                    }
                                }}
                            />
                        </div>
                        <Button
                            size="icon"
                            onClick={handleSubmitComment}
                            disabled={!newComment.trim() || submittingComment}
                            className="h-10 w-10 shrink-0"
                        >
                            <Send className="w-4 h-4" />
                        </Button>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Dialog */}
            <AlertDialog open={!!deleteCommentId} onOpenChange={(open) => !open && setDeleteCommentId(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete Comment?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Are you sure you want to delete this comment? This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleDeleteComment}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}

