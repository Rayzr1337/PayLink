import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  BillerCatalogRepository,
  BillerEntity,
  BillerServiceEntity,
  BillerServiceWithBiller,
} from '../application/biller-catalog.repository';
import {
  mapPrismaBillerServiceToEntity,
  mapPrismaBillerToEntity,
} from './prisma-biller-catalog.mapper';

@Injectable()
export class PrismaBillerCatalogRepository implements BillerCatalogRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAllBillers(): Promise<BillerEntity[]> {
    const rows = await this.prisma.biller.findMany();
    return rows.map(mapPrismaBillerToEntity);
  }

  async findBillerById(billerId: string): Promise<BillerEntity | null> {
    const row = await this.prisma.biller.findUnique({ where: { billerId } });
    return row ? mapPrismaBillerToEntity(row) : null;
  }

  async findServicesByBillerId(
    billerId: string,
  ): Promise<BillerServiceEntity[]> {
    const rows = await this.prisma.billerService.findMany({
      where: { billerId },
    });
    return rows.map(mapPrismaBillerServiceToEntity);
  }

  async findServiceById(
    serviceId: string,
  ): Promise<BillerServiceWithBiller | null> {
    const row = await this.prisma.billerService.findUnique({
      where: { billerServiceId: serviceId },
      include: { biller: true },
    });
    if (!row) {
      return null;
    }

    return {
      service: mapPrismaBillerServiceToEntity(row),
      biller: mapPrismaBillerToEntity(row.biller),
    };
  }
}
