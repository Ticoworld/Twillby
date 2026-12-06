CREATE UNIQUE INDEX treasury_live_adapter_unique ON treasury_accounts(adapter_reference) WHERE adapter_reference <> 'unconfigured';
