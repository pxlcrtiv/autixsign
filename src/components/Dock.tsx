import React, { useState } from 'react';
import { cn } from '@/lib/utils';
import { FileText, Users, Activity, Settings } from 'lucide-react';

interface DockItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  active?: boolean;
}

const getDockItemIcon = (id: string, size: number = 24) => {
  switch (id) {
    case 'documents':
      return <FileText size={size} />;
    case 'requests':
      return <Users size={size} />;
    case 'activity':
      return <Activity size={size} />;
    case 'settings':
      return <Settings size={size} />;
    default:
      return <FileText size={size} />;
  }
};

interface DockProps {
  items: DockItem[];
  onItemClick: (id: string) => void;
  className?: string;
}

const Dock: React.FC<DockProps> = ({ items, onItemClick, className }) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  return (
    <div 
      className={cn(
        'fixed bottom-4 left-0 right-0 flex justify-center items-center z-50',
        className
      )}
    >
      <div className="relative px-1 py-2 backdrop-blur-lg bg-black/40 rounded-2xl border border-white/10 shadow-2xl">
        <div className="flex items-center gap-0.5">
          {items.map((item, index) => (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              aria-label={item.label}
              className={cn(
                'p-3 rounded-full relative transition-all duration-200 group',
                hoveredIndex === index ? 'scale-110' : '',
                item.active ? 'bg-primary/20 text-primary' : 'hover:bg-white/10'
              )}
              onClick={() => onItemClick(item.id)}
              onKeyDown={(e) => {
                // icon-only dock: keyboard users get the same action (a11y
                // + testability — labels were hover-only before)
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onItemClick(item.id);
                }
              }}
              onMouseEnter={() => setHoveredIndex(index)}
              onMouseLeave={() => setHoveredIndex(null)}
            >
              {item.icon}
              
              {hoveredIndex === index && (
                <div className="absolute -top-10 left-1/2 transform -translate-x-1/2 bg-black/90 text-white text-xs px-2 py-1 rounded whitespace-nowrap">
                  {item.label}
                </div>
              )}
              
              {item.active && (
                <div className="absolute -bottom-1 w-1.5 h-1.5 bg-primary rounded-full" />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Dock;
export { getDockItemIcon };