export function migrationTarget(environment: NodeJS.ProcessEnv) {
  if (
    (environment.VERCEL || environment.VERCEL_ENV) &&
    environment.VERCEL_ENV !== "production"
  )
    return null;
  return environment.DATABASE_URL_UNPOOLED || environment.DATABASE_URL || "";
}
