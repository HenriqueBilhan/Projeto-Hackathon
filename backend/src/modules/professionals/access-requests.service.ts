import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource, Repository } from 'typeorm';
import { CARGOS, HealthUnit, Professional, ProfessionalAccessRequest, ProfessionalSpecialty, Role, User } from '../../database/entities';
import { isValidCpf, maskCpf, onlyDigits } from '../../common/utils/documents';
import { config } from '../../config/configuration';
import type { AuthUser } from '../../common/types';
import { AuditService } from '../core/audit.service';
import { NotificationsService } from '../core/notifications.service';
import { CreateAccessRequestDto, ReviewRequestDto } from './access-requests.dto';

const dto = (r: ProfessionalAccessRequest) => ({
  id: r.id, nome: r.name, cpf: maskCpf(r.cpf), cargo: r.cargo, registro: r.registration, especialidade: r.specialty?.name ?? '', unidadeId: r.unitId,
  unidadeNome: r.unit?.name ?? '', email: r.email, telefone: r.phone || '', status: r.status, solicitadoEm: r.createdAt, analisadoPor: r.reviewedBy, analisadoEm: r.reviewedAt, motivo: r.reviewNote,
});

@Injectable()
export class AccessRequestsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(ProfessionalAccessRequest) private readonly repo: Repository<ProfessionalAccessRequest>,
    @InjectRepository(ProfessionalSpecialty) private readonly specialties: Repository<ProfessionalSpecialty>,
    @InjectRepository(HealthUnit) private readonly units: Repository<HealthUnit>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Listas usadas pelo formulário público de solicitação. */
  async options() {
    const [units, specs] = await Promise.all([
      this.units.find({ where: { active: true }, order: { name: 'ASC' } }),
      this.specialties.find({ order: { name: 'ASC' } }),
    ]);
    return { cargos: CARGOS, especialidades: specs.map((s) => s.name), unidades: units.map((u) => ({ id: u.id, nome: u.name, tipo: u.category })) };
  }

  async create(d: CreateAccessRequestDto) {
    const cpf = onlyDigits(d.cpf);
    if (!isValidCpf(cpf)) throw new BadRequestException({ message: 'CPF inválido.', code: 'INVALID_CPF' });
    if (await this.users.exist({ where: { cpf } })) throw new ConflictException({ message: 'Já existe uma conta com este CPF. Use "Esqueci minha senha" se necessário.', code: 'CPF_IN_USE' });
    if (await this.repo.exist({ where: { cpf, status: 'Pendente' } })) throw new ConflictException({ message: 'Já existe uma solicitação pendente para este CPF. Aguarde a análise do gestor.', code: 'REQUEST_PENDING' });
    const unit = await this.units.findOne({ where: { id: d.unidadeId, active: true } });
    if (!unit) throw new BadRequestException({ message: 'Unidade inexistente.', code: 'UNIT_UNKNOWN' });
    const spec = await this.specialties.findOne({ where: { name: d.especialidade } });
    if (!spec) throw new BadRequestException({ message: `Especialidade "${d.especialidade}" não está no catálogo.`, code: 'SPECIALTY_UNKNOWN' });
    const passwordHash = await bcrypt.hash(d.senha, config.security.bcryptRounds);
    const r = await this.repo.save(this.repo.create({
      name: d.nome.trim(), cpf, cargo: d.cargo as any, registration: d.registro.trim(), specialtyId: spec.id, unitId: unit.id,
      email: d.email, phone: d.telefone || null, passwordHash, status: 'Pendente',
    }));
    await this.audit.log(null, 'Solicitação de acesso profissional', { detail: d.nome, userName: d.nome.trim(), unitId: unit.id });
    await this.notifications.notifyAdmins('Nova solicitação de acesso', `${r.name} (${r.cargo}) solicitou acesso em ${unit.name}.`, 'profissionais.html', 'user-plus');
    return { id: r.id, status: r.status, message: 'Solicitação enviada! O gestor da rede analisará seus dados. Quando aprovada, você entra com seu CPF e a senha escolhida.' };
  }

  async list(status?: string) {
    const items = await this.repo.find({ where: status ? { status: status as any } : {}, relations: { specialty: true, unit: true }, order: { createdAt: 'DESC' }, take: 500 });
    return items.map(dto);
  }

  private async pending(id: string) {
    const r = await this.repo.createQueryBuilder('r').addSelect('r.passwordHash').leftJoinAndSelect('r.specialty', 's').leftJoinAndSelect('r.unit', 'u').where('r.id = :id', { id }).getOne();
    if (!r) throw new NotFoundException('Solicitação não encontrada.');
    if (r.status !== 'Pendente') throw new ConflictException({ message: `Esta solicitação já foi ${r.status.toLowerCase()}.`, code: 'REQUEST_REVIEWED' });
    return r;
  }

  async approve(user: AuthUser, id: string) {
    const r = await this.pending(id);
    if (await this.users.exist({ where: { cpf: r.cpf } })) throw new ConflictException({ message: 'Já existe um usuário com este CPF.', code: 'CPF_IN_USE' });
    await this.ds.transaction(async (m) => {
      const p = await m.save(m.create(Professional, {
        name: r.name, cpf: r.cpf, cargo: r.cargo, registration: r.registration, specialtyId: r.specialtyId, unitId: r.unitId, email: r.email, phone: r.phone, active: true,
      }));
      const role = await m.findOneByOrFail(Role, { code: 'profissional' });
      await m.save(m.create(User, { cpf: r.cpf, name: r.name, email: r.email, roleId: role.id, professionalId: p.id, passwordHash: r.passwordHash, active: true, title: r.cargo }));
      await m.update(ProfessionalAccessRequest, r.id, { status: 'Aprovada', reviewedBy: user.name, reviewedAt: new Date(), reviewNote: null });
    });
    await this.audit.log(user, 'Aprovação de acesso profissional', { detail: r.name });
    return { ...dto({ ...r, status: 'Aprovada', reviewedBy: user.name, reviewedAt: new Date() } as ProfessionalAccessRequest) };
  }

  async deny(user: AuthUser, id: string, d: ReviewRequestDto) {
    const r = await this.pending(id);
    await this.repo.update(r.id, { status: 'Negada', reviewedBy: user.name, reviewedAt: new Date(), reviewNote: d.motivo?.trim() || null });
    await this.audit.log(user, 'Negação de acesso profissional', { detail: r.name });
    return { ...dto({ ...r, status: 'Negada', reviewedBy: user.name, reviewedAt: new Date(), reviewNote: d.motivo?.trim() || null } as ProfessionalAccessRequest) };
  }
}
