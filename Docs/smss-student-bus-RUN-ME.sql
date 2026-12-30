-- Script 45: which bus each transport student uses (vehicle earnings, stage V1; Docs/vehicle-earnings-design.md). Safe to run again.
-- Run it BEFORE the API build that has the Student Buses screen. It changes NO fee, due, payment or assignment: it adds one table and one trigger.
--   tb_student_transport_vehicles: from <from_date> this assignment used <vehicle_id> (NULL = not known from then on). Earlier rows keep earlier months.
--   The trigger records it however an assignment is made (assign screen, promotion, reactivation): automatically when exactly one bus serves the area.
BEGIN;

DO $key$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_tb_student_transport_school_id') THEN
        ALTER TABLE public.tb_student_transport ADD CONSTRAINT uq_tb_student_transport_school_id UNIQUE (school_id, student_transport_id);
    END IF;
END
$key$;

CREATE TABLE IF NOT EXISTS public.tb_student_transport_vehicles (
    transport_vehicle_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id            varchar(100) NOT NULL,
    student_transport_id bigint NOT NULL,
    vehicle_id           bigint,
    from_date            date NOT NULL,
    created_by           bigint,
    created_at           timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_tb_stv_assignment_date UNIQUE (student_transport_id, from_date),
    CONSTRAINT fk_tb_stv_assignment FOREIGN KEY (school_id, student_transport_id) REFERENCES public.tb_student_transport (school_id, student_transport_id) ON DELETE CASCADE,
    CONSTRAINT fk_tb_stv_vehicle FOREIGN KEY (school_id, vehicle_id) REFERENCES public.tb_vehicles (school_id, vehicle_id)
);
CREATE INDEX IF NOT EXISTS ix_tb_stv_vehicle ON public.tb_student_transport_vehicles (school_id, vehicle_id);

-- the ONE bus of an area: exactly one Active vehicle among the Active drivers who cover it, else NULL
CREATE OR REPLACE FUNCTION public.smss_area_single_vehicle(p_school text, p_area bigint) RETURNS bigint LANGUAGE sql STABLE AS $f$
    SELECT CASE WHEN count(DISTINCT v.vehicle_id) = 1 THEN min(v.vehicle_id) END
      FROM public.tb_driver_areas l
      JOIN public.tb_drivers d  ON d.school_id = l.school_id AND d.driver_id = l.driver_id
      JOIN public.tb_vehicles v ON v.school_id = d.school_id AND v.vehicle_id = d.vehicle_id
     WHERE l.school_id = p_school AND l.area_id = p_area
       AND d.status_id IN (SELECT sid FROM public.lut_status WHERE sname = 'Active' AND stype = 'general status')
       AND v.status_id IN (SELECT sid FROM public.lut_status WHERE sname = 'Active' AND stype = 'general status')
$f$;

CREATE OR REPLACE FUNCTION public.smss_record_student_bus() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE
    v_from    date;
    v_bus     bigint;
    v_earlier boolean;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.lut_status WHERE sid = NEW.status_id AND sname = 'Active' AND stype = 'general status') THEN
        RETURN NULL;   -- stopping transport keeps the history (end_date says when it stopped)
    END IF;
    IF TG_OP = 'INSERT' THEN
        v_from := NEW.start_date;
    ELSIF OLD.status_id IS DISTINCT FROM NEW.status_id THEN
        v_from := NEW.start_date;   -- assigned again after a stop
    ELSIF OLD.area_id IS DISTINCT FROM NEW.area_id THEN
        v_from := greatest((now() AT TIME ZONE 'Asia/Kolkata')::date, NEW.start_date);   -- a change of area takes effect today
    ELSE
        RETURN NULL;
    END IF;

    DELETE FROM public.tb_student_transport_vehicles WHERE student_transport_id = NEW.student_transport_id AND from_date >= v_from;
    v_bus := public.smss_area_single_vehicle(NEW.school_id, NEW.area_id);
    v_earlier := EXISTS (SELECT 1 FROM public.tb_student_transport_vehicles WHERE student_transport_id = NEW.student_transport_id);
    -- a NULL row only ENDS an earlier bus after a change of area; the same area assigned again keeps the bus chosen before
    IF v_bus IS NOT NULL OR (v_earlier AND TG_OP = 'UPDATE' AND OLD.area_id IS DISTINCT FROM NEW.area_id) THEN
        INSERT INTO public.tb_student_transport_vehicles (school_id, student_transport_id, vehicle_id, from_date, created_by)
        VALUES (NEW.school_id, NEW.student_transport_id, v_bus, v_from, NEW.changed_by);
    END IF;
    RETURN NULL;
END
$f$;

DROP TRIGGER IF EXISTS trg_tb_student_transport_bus ON public.tb_student_transport;
CREATE TRIGGER trg_tb_student_transport_bus AFTER INSERT OR UPDATE OF area_id, status_id, start_date ON public.tb_student_transport
    FOR EACH ROW EXECUTE FUNCTION public.smss_record_student_bus();

-- existing assignments (stopped ones too: their past months count): filled where exactly one bus serves the area
INSERT INTO public.tb_student_transport_vehicles (school_id, student_transport_id, vehicle_id, from_date)
SELECT t.school_id, t.student_transport_id, public.smss_area_single_vehicle(t.school_id, t.area_id), t.start_date
  FROM public.tb_student_transport t
 WHERE public.smss_area_single_vehicle(t.school_id, t.area_id) IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.tb_student_transport_vehicles x WHERE x.student_transport_id = t.student_transport_id);

SELECT count(*) AS assignments,
       count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.tb_student_transport_vehicles x WHERE x.student_transport_id = t.student_transport_id AND x.vehicle_id IS NOT NULL)) AS with_a_bus
  FROM public.tb_student_transport t;

COMMIT;
