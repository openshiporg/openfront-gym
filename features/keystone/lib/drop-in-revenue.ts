/**
 * Settled drop-in class payments. A drop-in is charged once and recorded only as a GymPayment
 * (metadata.kind "drop-in"); it has no MembershipPayment receipt, so money totals built from
 * receipts must add it here. Membership charges are never counted twice: they are matched by
 * their payment session's billing cycle, not by this metadata.
 */
export async function dropInRevenue(
  prisma: any,
  organizationId: string,
  currencyCode: string,
  window: { from?: Date; to: Date; inclusiveEnd?: boolean },
) {
  const result = await prisma.gymPayment.aggregate({
    where: {
      organizationId,
      currencyCode,
      status: { in: ["succeeded", "refunded"] },
      paymentSession: { is: { billingCycle: "drop-in" } },
      paymentDate: { ...(window.from ? { gte: window.from } : {}), ...(window.inclusiveEnd ? { lte: window.to } : { lt: window.to }) },
    },
    _sum: { amount: true, refundAmount: true },
    _count: { _all: true },
  });
  return {
    net: (result._sum.amount ?? 0) - (result._sum.refundAmount ?? 0),
    count: result._count._all as number,
  };
}
