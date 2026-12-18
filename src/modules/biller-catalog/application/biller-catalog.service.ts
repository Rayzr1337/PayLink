import { Inject, Injectable } from '@nestjs/common';
import { NotFoundError } from '../../../shared/errors';
import type { Money } from '../../../shared/money';
import type {
  BillerLookupPort,
  CatalogPort,
} from '../../../shared/ports';
import { billerCodeFromName } from './biller-code';
import {
  BILLER_CATALOG_REPOSITORY,
  type BillerCatalogRepository,
  type BillerEntity,
  type BillerServiceEntity,
} from './biller-catalog.repository';

export type CatalogServiceView = Awaited<
  ReturnType<CatalogPort['getService']>
>;

export interface BillerListItem {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly active: boolean;
}

export interface BillerServiceListItem {
  readonly id: string;
  readonly name: string;
  readonly requiredFields: readonly string[];
  readonly minAmount: Money;
  readonly maxAmount: Money;
  readonly active: boolean;
}

@Injectable()
export class BillerCatalogService implements CatalogPort, BillerLookupPort {
  constructor(
    @Inject(BILLER_CATALOG_REPOSITORY)
    private readonly repository: BillerCatalogRepository,
  ) {}

  async getService(serviceId: string): Promise<CatalogServiceView> {
    const found = await this.repository.findServiceById(serviceId);
    if (!found) {
      throw new NotFoundError(`Catalog service not found: ${serviceId}`);
    }

    return {
      serviceId: found.service.billerServiceId,
      billerCode: billerCodeFromName(found.biller.name),
      requiredFields: [...found.service.requiredFields],
      minAmount: found.service.minAmount,
      maxAmount: found.service.maxAmount,
      active: isServiceActive(found.biller, found.service),
    };
  }

  async listBillers(): Promise<BillerListItem[]> {
    const billers = await this.repository.findAllBillers();
    return billers.map((biller) => ({
      id: biller.billerId,
      name: biller.name,
      code: billerCodeFromName(biller.name),
      active: biller.active,
    }));
  }

  async findIdByCode(billerCode: string): Promise<string> {
    const normalizedCode = billerCode.trim().toUpperCase();
    const biller = (await this.repository.findAllBillers()).find(
      (candidate) => billerCodeFromName(candidate.name) === normalizedCode,
    );
    if (!biller) {
      throw new NotFoundError(`Biller not found: ${billerCode}`);
    }
    return biller.billerId;
  }

  async listServicesByBiller(
    billerId: string,
  ): Promise<BillerServiceListItem[]> {
    const biller = await this.repository.findBillerById(billerId);
    if (!biller) {
      throw new NotFoundError(`Biller not found: ${billerId}`);
    }

    const services = await this.repository.findServicesByBillerId(billerId);
    return services.map((service) => ({
      id: service.billerServiceId,
      name: service.name,
      requiredFields: [...service.requiredFields],
      minAmount: service.minAmount,
      maxAmount: service.maxAmount,
      active: isServiceActive(biller, service),
    }));
  }
}

function isServiceActive(
  biller: BillerEntity,
  service: BillerServiceEntity,
): boolean {
  return biller.active && service.active;
}
