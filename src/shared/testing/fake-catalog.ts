import { NotFoundError } from '../errors';
import type { CatalogPort } from '../ports';

export type CatalogService = Awaited<ReturnType<CatalogPort['getService']>>;

export class FakeCatalog implements CatalogPort {
  private readonly services = new Map<string, CatalogService>();

  constructor(services: CatalogService[] = []) {
    for (const service of services) {
      this.add(service);
    }
  }

  add(service: CatalogService): void {
    this.services.set(service.serviceId, this.copy(service));
  }

  async getService(serviceId: string): Promise<CatalogService> {
    const service = this.services.get(serviceId);
    if (!service) {
      throw new NotFoundError(`Catalog service not found: ${serviceId}`);
    }
    return this.copy(service);
  }

  private copy(service: CatalogService): CatalogService {
    return {
      ...service,
      requiredFields: [...service.requiredFields],
    };
  }
}
