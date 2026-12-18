import type {
  BillerCatalogRepository,
  BillerEntity,
  BillerServiceEntity,
  BillerServiceWithBiller,
} from '../application/biller-catalog.repository';

export class InMemoryBillerCatalogRepository implements BillerCatalogRepository {
  private readonly billers: BillerEntity[];
  private readonly services: BillerServiceEntity[];

  constructor(
    billers: readonly BillerEntity[] = [],
    services: readonly BillerServiceEntity[] = [],
  ) {
    this.billers = billers.map((biller) => ({ ...biller }));
    this.services = services.map((service) => ({
      ...service,
      requiredFields: [...service.requiredFields],
    }));
  }

  async findAllBillers(): Promise<BillerEntity[]> {
    return this.billers.map((biller) => ({ ...biller }));
  }

  async findBillerById(billerId: string): Promise<BillerEntity | null> {
    const biller = this.billers.find((item) => item.billerId === billerId);
    return biller ? { ...biller } : null;
  }

  async findServicesByBillerId(
    billerId: string,
  ): Promise<BillerServiceEntity[]> {
    return this.services
      .filter((service) => service.billerId === billerId)
      .map((service) => this.copyService(service));
  }

  async findServiceById(
    serviceId: string,
  ): Promise<BillerServiceWithBiller | null> {
    const service = this.services.find(
      (item) => item.billerServiceId === serviceId,
    );
    if (!service) {
      return null;
    }
    const biller = this.billers.find(
      (item) => item.billerId === service.billerId,
    );
    if (!biller) {
      return null;
    }
    return { service: this.copyService(service), biller: { ...biller } };
  }

  private copyService(service: BillerServiceEntity): BillerServiceEntity {
    return { ...service, requiredFields: [...service.requiredFields] };
  }
}
