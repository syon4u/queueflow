import { CalendarDays, LogIn, Search, Timer } from 'lucide-react';

export const visitorLinks = [
  { key: 'book', icon: CalendarDays, to: '/customer' },
  { key: 'checkIn', icon: LogIn, to: '/check-in' },
  { key: 'status', icon: Timer, to: '/status' },
  { key: 'find', icon: Search, to: '/appointment-lookup' },
] as const;
