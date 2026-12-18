import { MigrationInterface, QueryRunner } from "typeorm";

export class AddProfessionalAccessRequests1794700000000 implements MigrationInterface {
    name = 'AddProfessionalAccessRequests1794700000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE \`professional_access_requests\` (\`id\` varchar(36) NOT NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), \`name\` varchar(150) NOT NULL, \`cpf\` varchar(11) NOT NULL, \`cargo\` enum ('Médico', 'Enfermeiro', 'Técnico de enfermagem', 'Técnico de laboratório', 'Farmacêutico', 'Recepção') NOT NULL, \`registration\` varchar(40) NOT NULL, \`specialty_id\` varchar(36) NOT NULL, \`unit_id\` varchar(36) NOT NULL, \`email\` varchar(150) NOT NULL, \`phone\` varchar(40) NULL, \`password_hash\` varchar(100) NOT NULL, \`status\` enum ('Pendente', 'Aprovada', 'Negada') NOT NULL DEFAULT 'Pendente', \`reviewed_by\` varchar(150) NULL, \`reviewed_at\` datetime NULL, \`review_note\` varchar(255) NULL, INDEX \`IDX_par_cpf\` (\`cpf\`), INDEX \`IDX_par_status_created\` (\`status\`, \`created_at\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`ALTER TABLE \`professional_access_requests\` ADD CONSTRAINT \`FK_par_specialty\` FOREIGN KEY (\`specialty_id\`) REFERENCES \`professional_specialties\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`professional_access_requests\` ADD CONSTRAINT \`FK_par_unit\` FOREIGN KEY (\`unit_id\`) REFERENCES \`health_units\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE \`professional_access_requests\``);
    }
}
