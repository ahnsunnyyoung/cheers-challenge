import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";

export default function AuthCallback() {
  const { completeSignIn } = useAuth();
  const navigate = useNavigate();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    // 토큰이 주소창·방문 기록에 남지 않도록 바로 지운다.
    window.history.replaceState(null, "", window.location.pathname);

    if (!token) {
      toast.error("Failed to sign in");
      navigate("/login", { replace: true });
      return;
    }

    completeSignIn(token).then(() => {
      const redirect = localStorage.getItem("auth_redirect");
      localStorage.removeItem("auth_redirect");
      navigate(redirect || "/", { replace: true });
    });
  }, [completeSignIn, navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent"></div>
    </div>
  );
}
