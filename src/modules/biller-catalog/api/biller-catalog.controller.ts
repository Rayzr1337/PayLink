import { Controller, Get, Param, UseFilters } from '@nestjs/common';
import {
  BillerCatalogService,
  type BillerListItem,
  type BillerServiceListItem,
} from '../application/biller-catalog.service';
import { BillerCatalogExceptionFilter } from './biller-catalog-exception.filter';
import type {
  BillerResponseDto,
  BillerServiceResponseDto,
} from './biller-catalog.dto';

@Controller('billers')
@UseFilters(BillerCatalogExceptionFilter)
export class BillerCatalogController {
  constructor(
    private readonly billerCatalogService: BillerCatalogService,
  ) {}

  @Get()
  async listBillers(): Promise<BillerResponseDto[]> {
    const billers = await this.billerCatalogService.listBillers();
    return billers.map(toBillerResponseDto);
  }

  @Get(':id/services')
  async listServices(
    @Param('id') id: string,
  ): Promise<BillerServiceResponseDto[]> {
    const services =
      await this.billerCatalogService.listServicesByBiller(id);
    return services.map(toBillerServiceResponseDto);
  }
}

function toBillerResponseDto(biller: BillerListItem): BillerResponseDto {
  return {
    id: biller.id,
    name: biller.name,
    code: biller.code,
    active: biller.active,
  };
}

function toBillerServiceResponseDto(
  service: BillerServiceListItem,
): BillerServiceResponseDto {
  return {
    id: service.id,
    name: service.name,
    requiredFields: [...service.requiredFields],
    minAmount: service.minAmount.toString(),
    maxAmount: service.maxAmount.toString(),
    active: service.active,
  };
}
