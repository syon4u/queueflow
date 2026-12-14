export interface BookingIssue {
  id: string;
  message: string;
}

export function BookingFieldError({ id, issue }: { id: string; issue?: BookingIssue }) {
  return issue?.id === id
    ? <p role="alert" id="booking-error" className="text-sm font-semibold text-red-800 dark:text-red-300">{issue.message}</p>
    : null;
}
