import { useEffect, useState } from 'react';

interface Snowflake {
    id: number;
    left: number;
    animationDuration: number;
    animationDelay: number;
    opacity: number;
    size: number;
}

const SnowEffect = () => {
    const [snowflakes, setSnowflakes] = useState<Snowflake[]>([]);

    useEffect(() => {
        const isMobile = window.innerWidth < 768;
        const flakeCount = isMobile ? 30 : 50;

        const flakes: Snowflake[] = Array.from({ length: flakeCount }, (_, i) => ({
            id: i,
            left: Math.random() * 100,
            animationDuration: Math.random() * 5 + 8,
            animationDelay: Math.random() * 10,
            opacity: Math.random() * 0.6 + 0.4,
            size: Math.random() * 3 + 2,
        }));
        setSnowflakes(flakes);
    }, []);

    return (
        <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
            {snowflakes.map((flake) => (
                <div
                    key={flake.id}
                    className="absolute animate-fall"
                    style={{
                        left: `${flake.left}%`,
                        animationDuration: `${flake.animationDuration}s`,
                        animationDelay: `${flake.animationDelay}s`,
                        animationIterationCount: 'infinite',
                        opacity: flake.opacity,
                        top: '-10px',
                        willChange: 'transform',
                    }}
                >
                    <div
                        className="rounded-full bg-white"
                        style={{
                            width: `${flake.size}px`,
                            height: `${flake.size}px`,
                            boxShadow: '0 0 5px rgba(255, 255, 255, 0.8)',
                        }}
                    />
                </div>
            ))}
        </div>
    );
};

export default SnowEffect;

