import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, Equals, IsArray, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf, ValidateNested } from 'class-validator';
import { UploadDto } from '../../../common/files.js';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { IsContact, Trim } from '../../../common/validators/index.js';
import { PickupDto, TextsDto } from '../../stores/dtos/stores.dto.js';
import { Language } from '../../users/enums/language.enum.js';
import { ApplicationStatus, BusinessKind, DocumentType } from '../enums/sellers.enums.js';
import { IsNic } from '../validators/nic.validator.js';

export class BankAccountDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(100) bank: string;
  @Trim() @IsString() @IsNotEmpty() @MaxLength(100) branch: string;
  /** Must be the same person or business as the seller (D10). */
  @Trim() @IsString() @IsNotEmpty() @MaxLength(150) accountName: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s-]/g, '') : value)) @Matches(/^\d{6,20}$/, { message: 'Enter the account number, digits only.' }) accountNumber: string;
}
export class ShopDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(100) name: string;
  @ValidateNested() @Type(() => TextsDto) description: TextsDto = {};
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @ArrayUnique() @IsUUID('all', { each: true }) categoryIds: string[];
  @IsNotEmpty() @ValidateNested() @Type(() => PickupDto) pickup: PickupDto;
  /** Leave this out to add it later, or to keep the account that was sent before. */
  @IsOptional() @ValidateNested() @Type(() => BankAccountDto) bankAccount?: BankAccountDto;
}
export class IdentityDto {
  @IsEnum(BusinessKind) kind: BusinessKind;
  /** Exactly as on the NIC. */
  @Trim() @IsString() @IsNotEmpty() @MaxLength(150) ownerName: string;
  @IsNic() nicNumber: string;
  /** Needed for a registered business. */
  @ValidateIf((o: IdentityDto) => o.kind === BusinessKind.Registered || o.brNumber != null)
  @Trim() @IsString() @IsNotEmpty() @MaxLength(50) brNumber?: string;
}
export class ApplicationDto extends IdentityDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(150) businessName: string;
  @IsInt() districtId: number;
  /** Leave this out for a business that only buys, such as a hotel. */
  @IsOptional() @ValidateNested() @Type(() => ShopDto) shop?: ShopDto;
}
export class SubmitDto {
  @Equals(true, { message: 'Accept the seller terms first.' }) acceptTerms: boolean;
  /** The version that the seller read. Needed when the seller terms are on the website. */
  @IsOptional() @IsInt() termsVersion?: number;
}
export class ConfirmApplicationDto extends SubmitDto {
  @Trim() @IsContact() contact: string;
  @Trim() @Matches(/^\d{6}$/, { message: 'Enter the 6 digits.' }) code: string;
}
export class ChangeBankAccountDto extends BankAccountDto { @Trim() @Matches(/^\d{6}$/, { message: 'Enter the 6 digits.' }) code: string; }
export class DocumentDto extends UploadDto { @IsEnum(DocumentType) type: DocumentType; }
export class HelpOwnerDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(100) name: string;
  @Trim() @IsContact() contact: string;
  @IsEnum(Language) language: Language = Language.Sinhala;
}
/** `open` has everything that an administrator must do now, also a new document of an approved business. */
export const SELLER_LISTS = ['open', 'more_info', 'approved', 'rejected'] as const;
export class CheckDocumentDto {
  /** "version" from the link. A file that the seller sent after that cannot be approved unseen. */
  @IsOptional() @IsString() @MaxLength(64) version?: string;
}
export class SellerFilterDto extends PageDto {
  @IsOptional() @IsIn(SELLER_LISTS) list?: (typeof SELLER_LISTS)[number];
  @IsOptional() @IsEnum(ApplicationStatus) status?: ApplicationStatus;
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
}
export class BankFilterDto extends PageDto { @IsIn(['pending', 'approved', 'rejected', 'replaced']) status: string = 'pending'; }
