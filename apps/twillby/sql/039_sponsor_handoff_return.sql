ALTER TABLE sponsor_integrations ADD COLUMN return_url text;
ALTER TABLE activation_invitation_policies
 ADD COLUMN sponsor_integration_id uuid REFERENCES sponsor_integrations;
