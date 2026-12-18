import type {
  BillerListItem,
  BillerServiceListItem,
} from '../application/biller-catalog.service';
import type {
  BillerResponseDto,
  BillerServiceResponseDto,
} from './biller-catalog.dto';

export function toBillerResponseDto(biller: BillerListItem): BillerResponseDto {
  return {
    id: biller.id,
    name: biller.name,
    code: biller.code,
    active: biller.active,
  };
}

export function toBillerServiceResponseDto(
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
