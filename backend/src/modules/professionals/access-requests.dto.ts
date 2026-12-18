import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import { CARGOS } from '../../database/entities';
import { PASSWORD_RULE } from '../auth/auth.dto';

export class CreateAccessRequestDto {
  @ApiProperty() @IsString() @Length(3, 150) nome: string;
  @ApiProperty() @IsString() @MaxLength(14) cpf: string;
  @ApiProperty({ enum: CARGOS }) @IsIn(CARGOS as unknown as string[]) cargo: string;
  @ApiProperty({ example: 'CRM-RS 12345' }) @IsString() @Length(2, 40) registro: string;
  @ApiProperty() @IsString() @Length(2, 100) especialidade: string;
  @ApiProperty() @IsUUID() unidadeId: string;
  @ApiProperty() @IsEmail() @MaxLength(150) email: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) telefone?: string;
  @ApiProperty({ description: 'Senha de acesso (8+ caracteres, letras e números)' })
  @Matches(PASSWORD_RULE, { message: 'A senha deve ter 8+ caracteres, com letras e números.' }) senha: string;
}
export class ReviewRequestDto { @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) motivo?: string; }
