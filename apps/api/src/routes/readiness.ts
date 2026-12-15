/**
 * Pure onboarding-readiness logic (no framework imports) so it can be tested directly.
 * Every step is derived from stored evidence; nothing is a manually ticked box.
 */

export type StepKey =
  | 'business_info'
  | 'invitation_sent'
  | 'account_activated'
  | 'access_verified'
  | 'whatsapp_configured'
  | 'products_uploaded'
  | 'storefront_configured'
  | 'ordering_tested'
  | 'ready_for_handover';

export interface OnboardingStep {
  key: StepKey;
  label: string;
  complete: boolean;
  /** What proves the step (or, when incomplete, what is still missing). */
  evidence: string;
}

export interface ReadinessRow {
  id: string;
  status: string;
  owner_name: string;
  email: string;
  phone: string | null;
  whatsapp: string | null;
  business_name: string | null;
  category: string | null;
  location: string | null;
  storefront_slug: string | null;
  storefront_status: string | null;
  invitations_live: number;
  invitations_emailed: number;
  invitations_accepted: number;
  owner_memberships: number;
  owner_logins: number;
  products_ready: number;
  products_with_media: number;
  orders_total: number;
  orders_whatsapp: number;
  orders_web: number;
}

export const present = (v: string | null | undefined) => typeof v === 'string' && v.trim().length > 0;
export const validPhone = (v: string | null | undefined) => present(v) && String(v).replace(/\D/g, '').length >= 8;

export const READINESS_SQL = `SELECT v.id, v.status, v.owner_name, v.email, v.phone, v.whatsapp,
    p.business_name, p.category, p.location,
    s.slug AS storefront_slug, s.status AS storefront_status,
    (SELECT COUNT(*) FROM vendor_invitations i WHERE i.vendor_id = v.id AND i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at > ?1) AS invitations_live,
    (SELECT COUNT(*) FROM vendor_invitations i WHERE i.vendor_id = v.id AND i.revoked_at IS NULL AND i.sent_at IS NOT NULL) AS invitations_emailed,
    (SELECT COUNT(*) FROM vendor_invitations i WHERE i.vendor_id = v.id AND i.accepted_at IS NOT NULL) AS invitations_accepted,
    (SELECT COUNT(*) FROM vendor_memberships m WHERE m.vendor_id = v.id AND m.member_role = 'owner' AND m.status = 'active') AS owner_memberships,
    (SELECT COUNT(*) FROM login_events le
       INNER JOIN user u ON u.email = le.email COLLATE NOCASE
       INNER JOIN vendor_memberships m ON m.user_id = u.id AND m.vendor_id = v.id AND m.member_role = 'owner' AND m.status = 'active'
       WHERE le.success = 1) AS owner_logins,
    (SELECT COUNT(*) FROM products pr WHERE pr.vendor_id = v.id AND pr.archived_at IS NULL
       AND pr.availability IN ('available','preorder') AND pr.price_minor IS NOT NULL) AS products_ready,
    (SELECT COUNT(*) FROM products pr WHERE pr.vendor_id = v.id AND pr.archived_at IS NULL
       AND EXISTS (SELECT 1 FROM product_media pm WHERE pm.vendor_id = pr.vendor_id AND pm.product_id = pr.id)) AS products_with_media,
    (SELECT COUNT(*) FROM orders o WHERE o.vendor_id = v.id) AS orders_total,
    (SELECT COUNT(*) FROM orders o WHERE o.vendor_id = v.id AND o.ordering_channel = 'whatsapp') AS orders_whatsapp,
    (SELECT COUNT(*) FROM orders o WHERE o.vendor_id = v.id AND o.ordering_channel = 'web') AS orders_web
  FROM vendors v
  LEFT JOIN vendor_profiles p ON p.vendor_id = v.id
  LEFT JOIN storefronts s ON s.vendor_id = v.id
  WHERE v.archived_at IS NULL`;

export function buildSteps(r: ReadinessRow): OnboardingStep[] {
  const missingInfo = [
    ['business name', r.business_name], ['owner name', r.owner_name], ['contact email', r.email],
    ['category', r.category], ['location', r.location],
  ].filter(([, value]) => !present(value as string | null)).map(([label]) => label as string);

  const accepted = Number(r.invitations_accepted) > 0;
  const emailed = Number(r.invitations_emailed) > 0;
  const live = Number(r.invitations_live) > 0;
  const activated = Number(r.owner_memberships) > 0;
  const logins = Number(r.owner_logins);
  const products = Number(r.products_ready);
  const orders = Number(r.orders_total);
  const storefrontLive = r.storefront_status === 'active' && r.status === 'active';

  const steps: OnboardingStep[] = [
    {
      key: 'business_info', label: 'Business information configured', complete: missingInfo.length === 0,
      evidence: missingInfo.length === 0 ? `${r.business_name} · ${r.category} · ${r.location}` : `Missing: ${missingInfo.join(', ')}`,
    },
    {
      key: 'invitation_sent', label: 'Account invitation sent', complete: emailed || accepted,
      evidence: accepted ? 'Invitation was accepted by the vendor.'
        : emailed ? 'Invitation email was delivered; waiting for the vendor to accept.'
        : live ? 'A link was generated but email delivery is not confirmed. Share the link manually or configure email.'
        : 'No invitation has been issued yet.',
    },
    {
      key: 'account_activated', label: 'Account activated', complete: activated,
      evidence: activated ? 'Owner account exists with an active owner membership.' : 'The vendor has not accepted an invitation yet.',
    },
    {
      key: 'access_verified', label: 'Vendor access verified', complete: logins > 0,
      evidence: logins > 0 ? `Owner has signed in successfully ${logins} time${logins === 1 ? '' : 's'}.` : 'No successful vendor sign-in has been recorded.',
    },
    {
      key: 'whatsapp_configured', label: 'WhatsApp details configured', complete: validPhone(r.whatsapp),
      evidence: validPhone(r.whatsapp) ? `WhatsApp number on file (${r.whatsapp}).` : 'No valid WhatsApp number (at least 8 digits, with country code).',
    },
    {
      key: 'products_uploaded', label: 'Products uploaded', complete: products > 0,
      evidence: products > 0
        ? `${products} sellable product${products === 1 ? '' : 's'} (priced and available); ${r.products_with_media} with media.`
        : 'No priced, available product exists yet.',
    },
    {
      key: 'storefront_configured', label: 'Storefront configured', complete: storefrontLive,
      evidence: storefrontLive ? `Storefront /s/${r.storefront_slug} is live and the vendor is active.`
        : r.storefront_status === 'active' ? `Storefront is active but the vendor status is "${r.status}"; set the vendor to active.`
        : `Storefront is ${r.storefront_status ?? 'not provisioned'}; go live once the other steps are done.`,
    },
    {
      key: 'ordering_tested', label: 'Ordering tested', complete: orders > 0,
      evidence: orders > 0 ? `${orders} order${orders === 1 ? '' : 's'} recorded (${r.orders_whatsapp} WhatsApp, ${r.orders_web} website).`
        : 'No order has been placed through the storefront yet.',
    },
  ];
  const allDone = steps.every((s) => s.complete);
  steps.push({
    key: 'ready_for_handover', label: 'Ready for handover', complete: allDone,
    evidence: allDone ? 'Every step above is complete.'
      : `${steps.filter((s) => !s.complete).length} step${steps.filter((s) => !s.complete).length === 1 ? '' : 's'} remaining.`,
  });
  return steps;
}

export const summarise = (r: ReadinessRow) => {
  const steps = buildSteps(r);
  const core = steps.filter((s) => s.key !== 'ready_for_handover');
  const done = core.filter((s) => s.complete).length;
  const next = core.find((s) => !s.complete) ?? null;
  return {
    vendor_id: r.id, business_name: r.business_name, owner_name: r.owner_name, email: r.email, vendor_status: r.status,
    storefront_status: r.storefront_status, storefront_slug: r.storefront_slug,
    steps_complete: done, steps_total: core.length, ready_for_handover: done === core.length,
    next_step: next ? { key: next.key, label: next.label, evidence: next.evidence } : null,
  };
};

