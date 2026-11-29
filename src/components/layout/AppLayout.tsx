
import React from 'react';
import { SidebarProvider, SidebarInset, SidebarTrigger } from '@/components/ui/sidebar';

interface AppLayoutProps {
  sidebar: React.ReactNode;
  header?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const AppLayout: React.FC<AppLayoutProps> = ({
  sidebar,
  header,
  children,
  className = ""
}) => {
  return (
    <SidebarProvider>
      <div className={`min-h-screen flex w-full ${className}`}>
        {sidebar}
        <SidebarInset className="flex-1 min-w-0">
          <SidebarTrigger className="m-2 md:hidden" />
          {header && (
            <div className="bg-white border-b w-full">
              {header}
            </div>
          )}
          <div className="flex-1 p-3 sm:p-6 w-full">
            <div className="w-full mx-auto">
              {children}
            </div>
          </div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
};
