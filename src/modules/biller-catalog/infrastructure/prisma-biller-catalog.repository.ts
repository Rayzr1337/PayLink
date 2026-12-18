import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  BillerCatalogRepository,
  BillerEntity,
  BillerServiceEntity,
  BillerServiceWithBiller,
} from '../application/biller-catalog.repository';

@Injectable()
export class PrismaBillerCatalogRepository implements BillerCatalogRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAllBillers(): Promise<BillerEntity[]> {
    void this.prisma;
    throw new Error('not implemented');
  }

  async findBillerById(_billerId: string): Promise<BillerEntity | null> {
    void this.prisma;
    throw new Error('not implemented');
  }

  async findServicesByBillerId(
    _billerId: string,
  ): Promise<BillerServiceEntity[]> {
    void this.prisma;
    throw new Error('not implemented');
  }

  async findServiceById(
    _serviceId: string,
  ): Promise<BillerServiceWithBiller | null> {
    void this.prisma;
    throw new Error('not implemented');
  }
}
