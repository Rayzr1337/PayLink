import { Controller, Get, Param, UseFilters } from '@nestjs/common';
import { BillerCatalogService } from '../application/biller-catalog.service';
import { BillerCatalogExceptionFilter } from './biller-catalog-exception.filter';
import type {
  BillerResponseDto,
  BillerServiceResponseDto,
} from './biller-catalog.dto';
import {
  toBillerResponseDto,
  toBillerServiceResponseDto,
} from './biller-catalog.response';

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
