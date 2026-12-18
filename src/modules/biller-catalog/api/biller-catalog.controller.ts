import { Controller, Get, Param } from '@nestjs/common';
import { BillerCatalogService } from '../application/biller-catalog.service';
import type {
  BillerResponseDto,
  BillerServiceResponseDto,
} from './biller-catalog.dto';

@Controller('billers')
export class BillerCatalogController {
  constructor(
    private readonly billerCatalogService: BillerCatalogService,
  ) {}

  @Get()
  async listBillers(): Promise<BillerResponseDto[]> {
    void this.billerCatalogService;
    throw new Error('not implemented');
  }

  @Get(':id/services')
  async listServices(
    @Param('id') id: string,
  ): Promise<BillerServiceResponseDto[]> {
    void id;
    void this.billerCatalogService;
    throw new Error('not implemented');
  }
}
