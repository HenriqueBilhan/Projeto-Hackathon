import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from './base.entity';
import { HealthUnit } from './health-units.entities';

/** Especialidade/área de atuação (catálogo). */
@Entity('professional_specialties')
export class ProfessionalSpecialty extends BaseEntity {
  @Index({ unique: true }) @Column({ length: 100 }) name: string;
  /** Código CBO correspondente, quando conhecido (ex.: 225125). */
  @Column({ type: 'varchar', length: 10, nullable: true }) cbo: string | null;
}

export const CARGOS = ['Médico', 'Enfermeiro', 'Técnico de enfermagem', 'Técnico de laboratório', 'Farmacêutico', 'Recepção'] as const;

/** Profissional de saúde vinculado a uma unidade. */
@Entity('professionals')
@Index(['unitId', 'active'])
export class Professional extends BaseEntity {
  @Column({ length: 150 }) name: string;
  @Index({ unique: true }) @Column({ length: 11 }) cpf: string;
  @Column({ type: 'enum', enum: CARGOS }) cargo: (typeof CARGOS)[number];
  @Column({ name: 'registration', length: 40 }) registration: string;
  @ManyToOne(() => ProfessionalSpecialty, { nullable: false }) @JoinColumn({ name: 'specialty_id' }) specialty: ProfessionalSpecialty;
  @Column({ name: 'specialty_id' }) specialtyId: string;
  @ManyToOne(() => HealthUnit, { nullable: false, onDelete: 'RESTRICT' }) @JoinColumn({ name: 'unit_id' }) unit: HealthUnit;
  @Column({ name: 'unit_id' }) unitId: string;
  @Column({ length: 150 }) email: string;
  @Column({ type: 'varchar', length: 40, nullable: true }) phone: string | null;
  @Column({ default: true }) active: boolean;
}

export const REQUEST_STATUS = ['Pendente', 'Aprovada', 'Negada'] as const;

/** Solicitação de acesso feita pelo próprio profissional; o gestor da rede aprova (cria a conta) ou nega. */
@Entity('professional_access_requests')
@Index(['status', 'createdAt'])
export class ProfessionalAccessRequest extends BaseEntity {
  @Column({ length: 150 }) name: string;
  @Index() @Column({ length: 11 }) cpf: string;
  @Column({ type: 'enum', enum: CARGOS }) cargo: (typeof CARGOS)[number];
  @Column({ name: 'registration', length: 40 }) registration: string;
  @ManyToOne(() => ProfessionalSpecialty, { nullable: false }) @JoinColumn({ name: 'specialty_id' }) specialty: ProfessionalSpecialty;
  @Column({ name: 'specialty_id' }) specialtyId: string;
  @ManyToOne(() => HealthUnit, { nullable: false, onDelete: 'CASCADE' }) @JoinColumn({ name: 'unit_id' }) unit: HealthUnit;
  @Column({ name: 'unit_id' }) unitId: string;
  @Column({ length: 150 }) email: string;
  @Column({ type: 'varchar', length: 40, nullable: true }) phone: string | null;
  /** Hash bcrypt da senha escolhida pelo profissional (nunca a senha em texto). */
  @Column({ name: 'password_hash', length: 100, select: false }) passwordHash: string;
  @Column({ type: 'enum', enum: REQUEST_STATUS, default: 'Pendente' }) status: (typeof REQUEST_STATUS)[number];
  @Column({ name: 'reviewed_by', type: 'varchar', length: 150, nullable: true }) reviewedBy: string | null;
  @Column({ name: 'reviewed_at', type: 'datetime', nullable: true }) reviewedAt: Date | null;
  @Column({ name: 'review_note', type: 'varchar', length: 255, nullable: true }) reviewNote: string | null;
}
