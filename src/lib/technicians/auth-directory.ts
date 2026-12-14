import "server-only";

export type AuthDirectoryUser = {
  id: string;
  email: string | null;
  emailConfirmedAt: string | null;
};

type DirectoryPage = { users: AuthDirectoryUser[]; errorCode?: string };

export async function findAuthUserByEmail(
  email: string,
  listPage: (page: number, perPage: number) => Promise<DirectoryPage>,
): Promise<AuthDirectoryUser | null> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) throw new Error("TECHNICIAN_EMAIL_REQUIRED");

  const perPage = 1000;
  for (let page = 1; page <= 100; page += 1) {
    const result = await listPage(page, perPage);
    if (result.errorCode) throw new Error("AUTH_DIRECTORY_LOOKUP_FAILED");
    const match = result.users.find((user) => user.email?.trim().toLowerCase() === normalizedEmail);
    if (match) return match;
    if (result.users.length < perPage) return null;
  }
  throw new Error("AUTH_DIRECTORY_PAGE_LIMIT_REACHED");
}
