/** Error esperado, con mensaje apto para mostrar al usuario. */
export class StoreError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
