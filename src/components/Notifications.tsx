import { useState, useEffect } from "react";
import { Bell, Heart, MessageCircle, Beer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatDistanceToNow } from "date-fns";
import { useNavigate } from "react-router-dom";

interface Notification {
    id: string;
    type: 'like' | 'comment' | 'new_post';
    created_at: string;
    read: boolean;
    project_id: string;
    slot_id: string;
    sender: {
        display_name: string | null;
        avatar_url: string | null;
    };
    project: {
        name: string;
    };
    pint_slots: {
        slot_number: number;
    };
}

export function Notifications() {
    const { user } = useAuth();
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [open, setOpen] = useState(false);
    const navigate = useNavigate();

    useEffect(() => {
        if (user) {
            fetchNotifications();
            const unsubscribe = subscribeToNotifications();
            return () => {
                unsubscribe();
            };
        }
    }, [user]);

    useEffect(() => {
        if (open && unreadCount > 0) {
            markAsRead();
        }
    }, [open]);

    const fetchNotifications = async () => {
        try {
            const { data, error } = await supabase
                .from("notifications" as any)
                .select(`
          *,
          sender:sender_id(display_name, avatar_url),
          project:project_id(name),
          pint_slots:slot_id(slot_number)
        `)
                .eq("recipient_id", user?.id)
                .order("created_at", { ascending: false })
                .limit(20);

            if (error) throw error;

            const typedData = (data as any[]).map(item => ({
                ...item,
                sender: item.sender || { display_name: 'Unknown', avatar_url: null },
                project: item.project || { name: 'Project' },
                pint_slots: item.pint_slots || { slot_number: 0 }
            }));

            setNotifications(typedData);
            setUnreadCount(typedData.filter((n: Notification) => !n.read).length);
        } catch (error: any) {
            console.error("Error fetching notifications:", error);
            // toast.error("Failed to load notifications"); 
        }
    };

    const subscribeToNotifications = () => {
        const channel = supabase
            .channel('notifications-channel')
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'notifications',
                    filter: `recipient_id=eq.${user?.id}`,
                },
                (payload) => {
                    console.log("Notification received:", payload);
                    // Fetch fresh data to get the relations (sender name, etc.)
                    fetchNotifications();
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    };

    const markAsRead = async () => {
        try {
            // Optimistic update
            setUnreadCount(0);
            setNotifications(prev => prev.map(n => ({ ...n, read: true })));

            const { error } = await supabase
                .from("notifications" as any)
                .update({ read: true })
                .eq("recipient_id", user?.id)
                .eq("read", false);

            if (error) throw error;
        } catch (error) {
            console.error("Error marking notifications as read:", error);
        }
    };

    const handleNotificationClick = (notification: Notification) => {
        setOpen(false);
        if (notification.project_id && notification.pint_slots?.slot_number) {
            navigate(`/project/${notification.project_id}/slot/${notification.pint_slots.slot_number}`);
        } else if (notification.project_id) {
            navigate(`/project/${notification.project_id}`);
        }
    };

    const getIcon = (type: string) => {
        switch (type) {
            case 'like':
                return <Heart className="w-4 h-4 text-red-500 fill-red-500" />;
            case 'comment':
                return <MessageCircle className="w-4 h-4 text-blue-500 fill-blue-500" />;
            case 'new_post':
                return <Beer className="w-4 h-4 text-yellow-500 fill-yellow-500" />;
            default:
                return <Bell className="w-4 h-4 text-gray-500" />;
        }
    };

    const getMessage = (notification: Notification) => {
        const senderName = notification.sender.display_name || "Someone";
        const slotNum = notification.pint_slots?.slot_number;

        switch (notification.type) {
            case 'like':
                return (
                    <span>
                        <span className="font-semibold">{senderName}</span> cheered your pint #{slotNum}!
                    </span>
                );
            case 'comment':
                return (
                    <span>
                        <span className="font-semibold">{senderName}</span> commented on pint #{slotNum}.
                    </span>
                );
            case 'new_post':
                return (
                    <span>
                        <span className="font-semibold">{senderName}</span> posted pint #{slotNum}!
                    </span>
                );
            default:
                return "New notification";
        }
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button variant="outline" size="icon" className="relative">
                    <Bell className="w-5 h-5" />
                    {unreadCount > 0 && (
                        <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-background" />
                    )}
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 p-0">
                <div className="p-3 border-b font-semibold text-sm">Notifications</div>
                <ScrollArea className="h-[300px]">
                    {notifications.length === 0 ? (
                        <div className="p-4 text-center text-sm text-muted-foreground">
                            No notifications yet
                        </div>
                    ) : (
                        <div className="flex flex-col">
                            {notifications.map((notification) => (
                                <button
                                    key={notification.id}
                                    className={`w-full text-left p-3 flex gap-3 hover:bg-muted/50 transition-colors border-b last:border-0 ${!notification.read ? "bg-primary/5" : ""
                                        }`}
                                    onClick={() => handleNotificationClick(notification)}
                                >
                                    <div className="relative shrink-0">
                                        {notification.sender.avatar_url ? (
                                            <img
                                                src={notification.sender.avatar_url}
                                                alt=""
                                                className="w-10 h-10 rounded-full object-cover"
                                            />
                                        ) : (
                                            <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center font-bold text-muted-foreground">
                                                {notification.sender.display_name?.[0] || "?"}
                                            </div>
                                        )}
                                        <div className="absolute -bottom-1 -right-1 bg-background rounded-full p-0.5 shadow-sm">
                                            {getIcon(notification.type)}
                                        </div>
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm leading-tight text-foreground">
                                            {getMessage(notification)}
                                        </p>
                                        <p className="text-xs text-muted-foreground mt-1">
                                            {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true })}
                                        </p>
                                    </div>
                                    {!notification.read && (
                                        <div className="shrink-0 self-center">
                                            <div className="w-2 h-2 bg-primary rounded-full" />
                                        </div>
                                    )}
                                </button>
                            ))}
                        </div>
                    )}
                </ScrollArea>
            </PopoverContent>
        </Popover>
    );
}

