export const postgresMobileProfileMigration=`
CREATE TABLE console_pg_mobile_profiles(
 project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL CHECK(environment IN ('development','staging','production','test')),
 id text NOT NULL,profile jsonb NOT NULL CHECK(jsonb_typeof(profile)='object' AND profile->>'id'=id),created_at bigint NOT NULL,created_by text NOT NULL,
 PRIMARY KEY(project_id,tenant_id,environment,id),
 FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id) ON DELETE CASCADE
);
CREATE FUNCTION console_pg_mobile_profile_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Mobile profile is immutable'; END; $$;
CREATE TRIGGER console_pg_mobile_profile_immutable BEFORE UPDATE ON console_pg_mobile_profiles FOR EACH ROW EXECUTE FUNCTION console_pg_mobile_profile_immutable();
`;
