-- ====================================================================================================================
-- Script 40: self-service school registration requests (the public "Register free" form).
--
-- Adds: tb_school_registration_requests. PLATFORM-level table: it has NO school_id, because the school does not exist yet.
--
-- A visitor submits the form, proves their email with a code (AWAITING_CODE -> PENDING), and the Super Admin approves or rejects.
-- Approval creates the school through the SAME registration service as the Super Admin's own screen; this table only holds the request.
--
-- Decisions:
--  * status is a string code with a CHECK, like tb_enquiries (lut_status only holds Active / Inactive).
--    APPROVING is the short claim taken while the school is being created, so two approvals can never create two schools.
--  * The code and the request token are stored only as hashes.
--  * created_school_id deliberately has NO foreign key: the purge-all-schools script refuses an optional key into tb_schools,
--    and this row is the platform's history of the request.
--  * One email address can have only one request waiting for review (a partial unique index). Two requests for one school code
--    are allowed on purpose (school codes are public); the review screen flags them.
--
-- Needs tb_users. Run BEFORE starting the API build that contains this entity. Safe to run again: it prints ALREADY MIGRATED.
-- ====================================================================================================================
BEGIN;
DO $reg40$
BEGIN
    RAISE NOTICE 'Connected to database: %   (server port %, user %)', current_database(), inet_server_port(), current_user;
    IF to_regclass('public.tb_school_registration_requests') IS NOT NULL THEN
        RAISE NOTICE 'ALREADY MIGRATED: nothing changed';
        RETURN;
    END IF;
    IF to_regclass('public.tb_users') IS NULL THEN
        RAISE EXCEPTION 'tb_users is missing: this is not an SMSS database. Nothing was changed.';
    END IF;

    CREATE TABLE public.tb_school_registration_requests
    (
        request_id           bigint        GENERATED ALWAYS AS IDENTITY,
        status               varchar(20)   NOT NULL DEFAULT 'AWAITING_CODE',

        school_name          varchar(250)  NOT NULL,
        school_code          varchar(100)  NOT NULL,
        academic_start_year  smallint      NOT NULL,
        school_mobile        varchar(20),
        whatsapp_number      varchar(20)   NOT NULL,
        contact_type         varchar(100)  NOT NULL,
        contact_name         varchar(200)  NOT NULL,
        contact_email        varchar(150)  NOT NULL,
        contact_mobile       varchar(20)   NOT NULL,
        consent_given        boolean       NOT NULL DEFAULT FALSE,

        request_token_hash   varchar(64)   NOT NULL,
        code_hash            varchar(64),
        code_expires_at      timestamptz,
        code_attempts        integer       NOT NULL DEFAULT 0,
        code_sends           integer       NOT NULL DEFAULT 0,
        last_code_sent_at    timestamptz,
        email_verified_at    timestamptz,

        ip_address           varchar(45),
        user_agent           varchar(500),

        decided_by_user_id   bigint,
        decided_at           timestamptz,
        reject_reason        varchar(500),
        created_school_id    varchar(100),

        created_at           timestamptz   NOT NULL DEFAULT now(),
        updated_at           timestamptz,

        CONSTRAINT tb_school_registration_requests_pkey PRIMARY KEY (request_id),
        CONSTRAINT uq_tb_school_registration_requests_token UNIQUE (request_token_hash),
        CONSTRAINT fk_tb_school_registration_requests_decider FOREIGN KEY (decided_by_user_id) REFERENCES public.tb_users (user_id),
        CONSTRAINT chk_tb_school_registration_requests_status CHECK (status IN ('AWAITING_CODE', 'PENDING', 'APPROVING', 'APPROVED', 'REJECTED'))
    );

    CREATE UNIQUE INDEX uq_tb_school_registration_requests_waiting_email
        ON public.tb_school_registration_requests (contact_email) WHERE status IN ('PENDING', 'APPROVING');
    CREATE INDEX idx_tb_school_registration_requests_status_created ON public.tb_school_registration_requests (status, created_at DESC);
    CREATE INDEX idx_tb_school_registration_requests_email ON public.tb_school_registration_requests (contact_email, created_at DESC);
    CREATE INDEX idx_tb_school_registration_requests_code ON public.tb_school_registration_requests (lower(school_code));

    RAISE NOTICE 'MIGRATED: tb_school_registration_requests created.';
END
$reg40$;
COMMIT;
