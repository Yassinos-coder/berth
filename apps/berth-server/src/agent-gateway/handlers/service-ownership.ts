const FRESH_MS = 30_000;

/**
 * Whether a service is placed on the server an agent message came from, so one
 * server cannot speak for another's services. Answers are kept briefly because
 * log lines arrive far faster than the database should be asked.
 */
export class ServiceOwnership {
  private readonly answers = new Map<string, { serverId: Promise<string | null>; at: number }>();

  constructor(
    private readonly lookup: (serviceId: string) => Promise<string | null>,
    private readonly now: () => number = Date.now,
  ) {}

  async owns(serverId: string, serviceId: string): Promise<boolean> {
    return (await this.placedOn(serviceId)) === serverId;
  }

  private placedOn(serviceId: string): Promise<string | null> {
    const known = this.answers.get(serviceId);
    if (known && this.now() - known.at < FRESH_MS) return known.serverId;

    const serverId = this.lookup(serviceId);
    this.answers.set(serviceId, { serverId, at: this.now() });
    // A miss or a failure is not remembered: the service may be seconds old.
    serverId.then(
      (found) => found ?? this.answers.delete(serviceId),
      () => this.answers.delete(serviceId),
    );
    return serverId;
  }
}
