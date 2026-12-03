function parseListEnv(value: string | undefined): string[] {
  const trimmed = value?.trim()

  if (!trimmed) {
    return []
  }

  try {
    const parsed = JSON.parse(trimmed)
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item).toLowerCase())
    }
  } catch {
    //
  }

  return trimmed
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
}

let cachedAdminWallets: string[] | null = null
let cachedAdminEmails: string[] | null = null

function getAdminWallets(): string[] {
  if (cachedAdminWallets) {
    return cachedAdminWallets
  }

  cachedAdminWallets = parseListEnv(process.env.ADMIN_WALLETS)
  return cachedAdminWallets
}

function getAdminEmails(): string[] {
  if (cachedAdminEmails) {
    return cachedAdminEmails
  }

  cachedAdminEmails = parseListEnv(process.env.ADMIN_EMAILS)
  return cachedAdminEmails
}

export function isAdminWallet(address?: string | null): boolean {
  if (!address) {
    return false
  }

  return getAdminWallets().includes(address.toLowerCase())
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) {
    return false
  }

  return getAdminEmails().includes(email.toLowerCase())
}

export function isAdminUser(user?: { address?: string | null; email?: string | null } | null): boolean {
  if (!user) {
    return false
  }

  return isAdminWallet(user.address) || isAdminEmail(user.email)
}
