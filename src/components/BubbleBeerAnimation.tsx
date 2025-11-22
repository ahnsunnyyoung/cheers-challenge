import React, { useEffect, useState } from 'react';
import { Beer } from 'lucide-react';
import './BubbleBeerAnimation.css';

interface BubbleBeerAnimationProps {
    trigger: boolean;
    x: number;
    y: number;
}

export function BubbleBeerAnimation({ trigger, x, y }: BubbleBeerAnimationProps) {
    const [bubbles, setBubbles] = useState<{ id: number; x: number; y: number; delay: number }[]>([]);

    useEffect(() => {
        if (trigger) {
            const newBubbles = Array.from({ length: 8 }).map((_, i) => ({
                id: Date.now() + i,
                x: (Math.random() - 0.5) * 60, // Spread horizontally
                y: (Math.random() - 0.5) * 20, // Spread vertically slightly
                delay: Math.random() * 0.3,
            }));
            setBubbles(newBubbles);
        }
    }, [trigger]);

    if (!trigger && bubbles.length === 0) return null;

    return (
        <div
            className="fixed pointer-events-none z-50"
            style={{ left: x, top: y }}
        >
            {bubbles.map((bubble) => (
                <div
                    key={bubble.id}
                    className="absolute animate-float-up text-primary"
                    style={{
                        left: bubble.x,
                        top: bubble.y,
                        animationDelay: `${bubble.delay}s`,
                    }}
                    onAnimationEnd={() => {
                        setBubbles((prev) => prev.filter((b) => b.id !== bubble.id));
                    }}
                >
                    <Beer className="w-6 h-6" />
                </div>
            ))}
        </div>
    );
}

