interface RegistrationCredentials {
  email: string;
  password: string;
}

interface RegistrationRepository {
  emailExists(email: string): Promise<boolean>;
}

export async function register(
  _credentials: RegistrationCredentials,
  _repository: RegistrationRepository,
): Promise<void> {
  throw new Error("Registration service is not implemented");
}
