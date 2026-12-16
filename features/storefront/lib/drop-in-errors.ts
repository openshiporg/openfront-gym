// Only known command refusals may travel through the schedule redirect.
// A request error can contain private provider or GraphQL diagnostics.
const dropInMessages = new Set([
  "Sign in to book a drop-in class",
  "Account is not assigned to a club",
  "Choose a class",
  "Account not found",
  "Drop-in classes aren't sold online. Contact the front desk to arrange a visit.",
  "Drop-in checkout supports USD only",
  "This class isn't available to book",
  "This class has already started",
  "This class's location is closed for new bookings",
  "This class's room is closed for new bookings",
  "Your membership covers classes; book it directly",
  "Your membership needs attention before you can book. Review it in your account.",
  "This class is full. Drop-ins can book classes with open spaces.",
  "Your club profile isn't active. Contact the front desk.",
  "You're already booked for this class",
  "Checkout is already starting. Wait a moment and try again to resume it.",
  "The class price changed. Let the earlier checkout expire or contact the club before paying.",
  "This organization is not accepting new activity",
  "Card checkout is not available for this payment provider",
  "Participation is unavailable during an active facility closure",
  "Registered participant verification is required by studio policy",
  "Adult age verification is required before participation",
  "Current waiver verification is required before participation",
]);

export function dropInMessage(value: unknown) {
  return typeof value === "string" && dropInMessages.has(value)
    ? value
    : "We couldn’t confirm checkout. Check your bookings or contact the club before paying again.";
}
