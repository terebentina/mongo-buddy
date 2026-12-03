import * as React from 'react';
import { cn } from '@renderer/lib/utils';

function ButtonGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      role="group"
      className={cn(
        'flex items-center',
        // Every button gets a border so borderless variants line up with outlined ones and keep their size when toggled
        '[&>button]:border [&>button[aria-pressed=true]]:border-primary',
        '[&>button:not(:first-of-type)]:rounded-l-none [&>button:not(:first-of-type)]:border-l-0 [&>button:not(:last-of-type)]:rounded-r-none',
        className
      )}
      {...props}
    />
  );
}

export { ButtonGroup };
