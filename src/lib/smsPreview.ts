export function previewSMSCommand(message: string) {
  const command = message.trim().toUpperCase();
  const delay = /^LATE(?: (5|10|15|20|30))?$/.exec(command);
  let response = 'Available commands are R, LATE 5, LATE 10, LATE 15, LATE 20, LATE 30 and CANCEL.';
  if (command === 'R') response = 'Your sample appointment is scheduled at Sample Office.';
  if (delay) response = 'Your sample appointment has a reported delay of ' + (delay[1] || 5) + ' minutes.';
  if (command === 'CANCEL') response = 'Your sample appointment has been cancelled.';
  return { command, response };
}
