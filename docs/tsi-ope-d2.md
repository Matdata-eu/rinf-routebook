# TSI OPE Appendix D2 in RINF

Appendix D2 of the TSI OPE (Reg. (EU) 2019/773 as amended by 2023/1693) lists what the infrastructure manager provides to the railway undertaking for the route book. The ERA ontology tags each RINF property with the D2 row it serves (`era:tsiOPEAppendixD2Index`). This table lists those properties and whether Routebook reads them; the key in brackets is the section parameter in `packages/routebook/src/params.ts`.

Source: ERA ontology `ontology.ttl`, commit 7ac6de18 (2026-11-23) of [era-ontology](https://gitlab.com/era-europa-eu/public/interoperable-data-programme/era-ontology/era-ontology). The routebook panel shows the state of each row per route (`D2_ELEMENTS` and `d2Contents` in `packages/routebook/src/d2.ts`).

Rows 3.1.5, 3.1.6, 3.2.6 and 3.2.8 are blank in the regulation; the ontology still tags `specialAreaType` with 3.2.6.

How the data hangs together, checked on rinf-plus for Norway (0076) on 2026-12-05:

- Platform edges (`era:PlatformEdge`) have no link to a track or an OP; nothing points at them. Routebook places them by their `era:netReference` and gives them to the running tracks on the same elements; the routebook gives each platform the route passes to the nearest operational point. Their label (e.g. "Hensetn.plf.4") says more than `era:platformId` ("Plattform").
- The servicing installations (`era:hasToiletDischarge` and the others, RINF 1.2.2.0.4, not tagged with a D2 row in the ontology) sit on `era:Siding`, which is `era:isPartOf` the OP. Routebook gives an OP the installations of the sidings that are part of it or lie in its area.
- The infrastructure manager is `era:infrastructureManager` (an `OrganisationRole`), whose `era:roleOf` body has the `era:organisationCode`. `era:imCode` is not published anywhere.
- Tracks are `era:isPartOf` their radio block centre (2 datasets, 10 RBCs); the RBC has its `era:rbcID`, `era:rbcPhone` and a label.
- A document (`era:Document`) has an `era:documentUrl` (RINF's download link) and an `rdfs:label` with the file name, sometimes percent-encoded.
- The lineside distance indication is a node reached from the running track, with `era:linesideDistanceIndicationFrequency` (metres), `…Appearance` and `…Positioning` (concepts); Norway shares one default node.
- Not tagged with a D2 row but used for 3.3.3 / 3.3.4: `era:documentRestrictionPowerConsumption` (RINF 1.1.1.2.5.4) and `era:documentRestrictionPositionContactLineSeparation` (1.1.1.2.5.5). For 3.1.7: `era:gsmROptionalFunctions` (1.1.1.3.3.3). For 3.2.3: `era:hasEmergencyPlan`, `era:nationalRollingStockFireCategory` and `era:tunnelDocRef`.
- No dataset publishes `era:platformEdge`, `era:siding`, `era:atoGradeAutomation` or `era:specialAreaType`. Norway publishes no `era:operatingLanguage` or `era:operationalRegimeType`.

| D2 | ERA property | Label | RINF index | On | Routebook reads it |
| --- | --- | --- | --- | --- | --- |
| 1.1 | `era:organisationCode` | organisation code | 1.1.0.0.0.1, 1.1.1.1.8.1, 1.2.1.0.0.1, 1.2.1.0.5.1, 1.2.1.0.6.1, 1.2.2.0.0.1, 1.2.2.0.5.1 | Body | yes (imCode, through `era:infrastructureManager` and `era:roleOf`) |
| 2.1 | `era:digitalSchematicOverview` | Digital schematic overview | 1.2.0.0.0.7.2 | OperationalPoint | no |
| 2.1 | `era:hasSchematicOverviewOPDigitalForm` | Schematic overview of the operational point in digital form | 1.2.0.0.0.7 | OperationalPoint | no |
| 2.1 | `era:schematicOverviewOP` | Schematic overview of the operational point | 1.2.0.0.0.7.1 | OperationalPoint | no |
| 2.1.1 | `geo:asWKT` | asWKT | 1.1.0.0.1.1, 1.1.1.0.1.1, 1.1.1.3.14.6, 1.2.0.0.0.5, 1.2.1.0.8.5 |  | yes |
| 2.1.2 | `geo:asWKT` | asWKT | 1.1.0.0.1.1, 1.1.1.0.1.1, 1.1.1.3.14.6, 1.2.0.0.0.5, 1.2.1.0.8.5 |  | yes |
| 2.2.1 | `era:sidingId` | Identification of siding | 1.2.2.0.0.2 | Siding | yes (schematic) |
| 2.2.1.1 | `era:lineId` | line identifier | 1.1.0.0.0.2 | LinearPositioningSystem | yes |
| 2.2.1.1 | `era:lineNationalId` | (deprecated) National line identification | 1.1.0.0.0.2 | LineReference, SectionOfLine | yes |
| 2.2.1.1 | `era:trackDirection` | Normal running direction | 1.1.1.0.0.2 | RunningTrack | yes (trackDirection) |
| 2.2.1.1 | `era:trackId` | Identification of track | 1.1.1.0.0.1, 1.2.1.0.0.2 | RunningTrack | yes |
| 2.2.1.4 | `era:sidingId` | Identification of siding | 1.2.2.0.0.2 | Siding | yes (schematic) |
| 2.2.2 | `era:kilometer` | kilometer number | 1.2.0.0.0.6 | KilometricPost | yes (km posts) |
| 2.2.2 | `era:opType` | Type of operational point | 1.2.0.0.0.4 | OperationalPoint | yes |
| 2.2.2 | `era:primaryLocation` | primary location | 1.2.0.0.0.3 | InfrastructureElement | yes |
| 2.2.2 | `era:primaryLocationCode` | Primary location code | 1.2.0.0.0.3 | PrimaryLocation | yes |
| 2.2.2 | `era:uopid` | Unique OP ID | 1.2.0.0.0.2 | OperationalPoint | yes |
| 2.2.2 | `geo:asWKT` | asWKT | 1.1.0.0.1.1, 1.1.1.0.1.1, 1.1.1.3.14.6, 1.2.0.0.0.5, 1.2.1.0.8.5 |  | yes |
| 2.2.3 | `era:relativeDistanceDangerPoint` | Relative distance of the danger point | 1.1.1.3.14.4, 1.2.1.0.8.4 | Signal | yes (signal items) |
| 2.2.3 | `era:signalId` | Name of signal | 1.1.1.3.14.1, 1.2.1.0.8.1 | Signal | label only (see RINF_GAPS) |
| 2.2.3 | `era:signalOrientation` | Signal orientation | 1.1.1.3.14.3, 1.2.1.0.8.3 | CommonCharacteristicsSubset, Signal | no (Routebook uses the net reference direction) |
| 2.2.3 | `era:signalType` | Type of signal | 1.1.1.3.14.2, 1.2.1.0.8.2 | CommonCharacteristicsSubset, Signal | yes |
| 2.3.1 | `era:opName` | Name of operational point | 1.2.0.0.0.1 | OperationalPoint | yes |
| 2.3.2 | `era:opType` | Type of operational point | 1.2.0.0.0.4 | OperationalPoint | yes |
| 2.3.3 | `era:relativeDistanceDangerPoint` | Relative distance of the danger point | 1.1.1.3.14.4, 1.2.1.0.8.4 | Signal | yes (signal items) |
| 2.3.3 | `era:signalId` | Name of signal | 1.1.1.3.14.1, 1.2.1.0.8.1 | Signal | label only (see RINF_GAPS) |
| 2.3.3 | `era:signalOrientation` | Signal orientation | 1.1.1.3.14.3, 1.2.1.0.8.3 | CommonCharacteristicsSubset, Signal | no (Routebook uses the net reference direction) |
| 2.3.3 | `era:signalType` | Type of signal | 1.1.1.3.14.2, 1.2.1.0.8.2 | CommonCharacteristicsSubset, Signal | yes |
| 2.3.5 | `era:platformId` | Identification of platform | 1.2.1.0.6.2 | PlatformEdge | yes (platforms) |
| 2.3.6 | `era:lengthOfPlatform` | Usable length of platform | 1.2.1.0.6.4 | PlatformEdge | yes (platforms) |
| 2.3.7 | `era:platformHeight` | Height of platform | 1.2.1.0.6.5 | CommonCharacteristicsSubset, PlatformEdge | yes (platforms) |
| 2.3.8 | `era:hasPlatformCurvature` | Curvature of the platform | 1.2.1.0.6.8 | CommonCharacteristicsSubset, PlatformEdge | yes (platforms) |
| 3.1.1 | `era:opStart` | Operational point at start of section of line | 1.1.0.0.0.3 | SectionOfLine | yes |
| 3.1.2 | `era:opEnd` | Operational point at end of section of line | 1.1.0.0.0.4 | SectionOfLine | yes |
| 3.1.3 | `era:linesideDistanceIndication` | Lineside distance indication | 1.1.1.0.0.3 | CommonCharacteristicsSubset, RunningTrack | yes (linesideDistance: frequency, appearance, positioning) |
| 3.1.4 | `era:maximumPermittedSpeed` | Maximum permitted speed | 1.1.1.1.2.5 | CommonCharacteristicsSubset, RunningTrack | yes (speed) |
| 3.1.7 | `era:gsmRVersion` | GSM-R version | 1.1.1.3.3.1, 1.2.1.1.2.1 | CommonCharacteristicsSubset, RunningTrack, VehicleType | yes (gsmR) |
| 3.1.7 | `era:legacyRadioSystem` | Class B or other radio systems installed (Radio Legacy Systems) | 1.1.1.3.6.1, 1.2.1.1.5.1 | CommonCharacteristicsSubset, Restriction, RunningTrack, VehicleType | yes (legacyRadio) |
| 3.2.1 | `era:gradientProfile` | Gradient profile | 1.1.1.1.3.6 | CommonCharacteristicsSubset, RunningTrack | yes (approximate) |
| 3.2.2 | `era:gradientProfile` | Gradient profile | 1.1.1.1.3.6 | CommonCharacteristicsSubset, RunningTrack | yes (approximate) |
| 3.2.3 | `era:hasEvacuationAndRescuePoints` | Existence of evacuation and rescue points | 1.1.1.1.8.13, 1.2.1.0.5.11, 1.2.2.0.5.10 | CommonCharacteristicsSubset, Tunnel | yes (tunnel details) |
| 3.2.3 | `era:hasWalkway` | Existence of walkways | 1.1.1.1.8.12, 1.2.1.0.5.10, 1.2.2.0.5.9 | CommonCharacteristicsSubset, Tunnel | yes (tunnel details) |
| 3.2.3 | `era:lengthOfPlatform` | Usable length of platform | 1.2.1.0.6.4 | PlatformEdge | yes (platforms) |
| 3.2.3 | `era:lengthOfSectionOfLine` | Length of section of line | 1.1.0.0.0.5 | SectionOfLine | yes |
| 3.2.3 | `era:lengthOfSiding` | Usable length of siding | 1.2.2.0.2.1 | Siding | no |
| 3.2.3 | `era:lengthOfTunnel` | Length of tunnel | 1.1.1.1.8.7, 1.2.1.0.5.5, 1.2.2.0.5.5 | Tunnel | yes |
| 3.2.3 | `era:rollingStockFireCategory` | Fire category of rolling stock required | 1.1.1.1.8.10, 1.2.1.0.5.7, 1.2.2.0.5.7 | CommonCharacteristicsSubset, Tunnel | yes (tunnel details) |
| 3.2.3 | `era:specialAreaType` | Special area type | 1.1.0.0.1.1 | SpecialArea | no, published by no dataset (RINF_GAPS specialAreas) |
| 3.2.3 | `era:specialTunnelArea` | Special tunnel area |  | Tunnel | no |
| 3.2.3 | `era:tunnelIdentification` | Tunnel identification | 1.1.1.1.8.2, 1.2.1.0.5.2, 1.2.2.0.5.2 | Tunnel | yes |
| 3.2.4 | `era:specialAreaType` | Special area type | 1.1.0.0.1.1 | SpecialArea | no, published by no dataset (RINF_GAPS specialAreas) |
| 3.2.5 | `era:existenceOfIndustrialRisk` | Industrial risks — locations where it is dangerous for the driver to step out | 1.1.0.0.1.1 | CommonCharacteristicsSubset, SectionOfLine | yes (industrialRisk, on the section of line) |
| 3.2.5 | `era:specialAreaType` | Special area type | 1.1.0.0.1.1 | SpecialArea | no, published by no dataset (RINF_GAPS specialAreas) |
| 3.2.5 | `geo:asWKT` | asWKT | 1.1.0.0.1.1, 1.1.1.0.1.1, 1.1.1.3.14.6, 1.2.0.0.0.5, 1.2.1.0.8.5 |  | yes |
| 3.2.6 | `era:specialAreaType` | Special area type | 1.1.0.0.1.1 | SpecialArea | no, published by no dataset (RINF_GAPS specialAreas) |
| 3.2.7 | `era:etcsBaseline` | ETCS baseline | 1.1.1.3.2.2, 1.2.1.1.1.2 | ETCS, VehicleType | yes (etcsBaseline) |
| 3.2.7 | `era:etcsLevelType` | European Train Control System (ETCS) level | 1.1.1.3.2.1, 1.2.1.1.1.1 | ETCS | yes (etcsLevel) |
| 3.2.7 | `era:operationalRegimeType` | Operational regime | 1.1.0.0.1.3 | SectionOfLine | yes (operationalRegime) |
| 3.3.1 | `era:energySupplySystem` | Energy supply system (Voltage and frequency) | 1.1.1.2.2.1.2 | ContactLineSystem, VehicleType | yes (energySupply) |
| 3.3.2 | `era:maxTrainCurrent` | Maximum train current | 1.1.1.2.2.2 | ContactLineSystem | yes (maxTrainCurrent) |
| 3.3.5 | `era:specialAreaType` | Special area type | 1.1.0.0.1.1 | SpecialArea | no, published by no dataset (RINF_GAPS specialAreas) |
| 3.3.6 | `era:specialAreaType` | Special area type | 1.1.0.0.1.1 | SpecialArea | no, published by no dataset (RINF_GAPS specialAreas) |
| 3.3.7 | `era:conditionalRegenerativeBrake` | Permission for regenerative braking | 1.1.1.2.2.4 | ContactLineSystem | yes (regenerativeBraking) |
| 3.3.7 | `era:conditionsAppliedRegenerativeBraking` | Conditions applying in regards to regenerative braking | 1.1.1.2.2.4.1 | ContactLineSystem | yes (regenerativeBrakingDoc) |
| 3.3.8 | `era:maxCurrentStandstillPantograph` | Maximum current at standstill per pantograph | 1.1.1.2.2.3, 1.2.2.0.6.1 | ContactLineSystem, Siding, VehicleTypeConfigParameterSet | yes (maxCurrentStandstill) |
| 3.4.1 | `era:etcsDegradedSituation` | ETCS level for degraded situation | 1.1.1.3.10.1, 1.2.1.1.9.1 | CommonCharacteristicsSubset, RunningTrack | yes (etcsDegraded) |
| 3.4.1 | `era:otherTrainProtection` | Other train protection, control and warning systems for degraded situation | 1.1.1.3.10.2, 1.2.1.1.9.2 | CommonCharacteristicsSubset, RunningTrack | yes (otherProtection) |
| 3.4.2 | `era:conditionsSwitchTrainProtectionSystems` | Special conditions to switch over between different class B train protection, control and warning systems | 1.1.1.3.8.1.1, 1.2.1.1.7.1.1 | CommonCharacteristicsSubset, RunningTrack | yes (switchProtectionConditions) |
| 3.4.2 | `era:switchProtectControlWarning` | Existence of switch over between different protection, control and warning systems while running | 1.1.1.3.8.1, 1.2.1.1.7.1 | CommonCharacteristicsSubset, Track | yes (switchProtection) |
| 3.4.3 | `era:conditionsSwitchClassBSystems` | Special technical conditions required to switch over between ERTMS/ETCS and Class B systems | 1.1.1.3.8.3, 1.2.1.1.7.3 | CommonCharacteristicsSubset, RunningTrack | yes (switchEtcsClassBDoc) |
| 3.4.4 | `era:instructionsSwitchRadioSystems` | Special instructions to switch over between different radio systems | 1.1.1.3.8.2.1, 1.2.1.1.7.2.1 | CommonCharacteristicsSubset, RunningTrack | yes (switchRadioDoc) |
| 3.4.4 | `era:radioNetworkId` | Radio Network ID | 1.1.1.3.3.12, 1.2.1.1.2.13 | CommonCharacteristicsSubset, RunningTrack | yes (radioNetworkId) |
| 3.4.4 | `era:switchRadioSystem` | Existence of switch over between different radio systems | 1.1.1.3.8.2, 1.2.1.1.7.2 | CommonCharacteristicsSubset, Track | yes (switchRadio) |
| 3.4.5 | `era:eddyCurrentBraking` | Use of eddy current brakes | 1.1.1.1.6.2, 1.2.1.0.4.2 | CommonCharacteristicsSubset, RunningTrack | yes (eddyCurrentBraking) |
| 3.4.5 | `era:eddyCurrentBrakingConditionsDocument` | Document with the conditions for the use of eddy current brakes | 1.1.1.1.6.4 | CommonCharacteristicsSubset, RunningTrack | yes (eddyCurrentBrakingDoc) |
| 3.4.6 | `era:magneticBraking` | Use of magnetic brakes | 1.1.1.1.6.3, 1.2.1.0.4.3 | CommonCharacteristicsSubset, RunningTrack | yes (magneticBraking) |
| 3.4.6 | `era:magneticBrakingConditionsDocument` | Document with the conditions for the use of magnetic brakes | 1.1.1.1.6.5 | CommonCharacteristicsSubset, RunningTrack | yes (magneticBrakingDoc) |
| 3.4.7 | `era:idPhoneErtmsRadioBlockCenter` | (deprecated) ID and phone number of ERTMS/ETCS Radio Block Center | 1.1.1.3.2.17, 1.2.1.1.1.17 |  | deprecated |
| 3.4.7 | `era:rbcID` | ID of ERTMS/ETCS Radio Block Center | 1.1.1.3.2.17, 1.2.1.1.1.17 | RadioBlockCenter | yes (rbc, tracks are era:isPartOf the RBC) |
| 3.4.7 | `era:rbcPhone` | Phone number of ERTMS/ETCS Radio Block Center | 1.1.1.3.2.17, 1.2.1.1.1.17 | RadioBlockCenter | yes (rbc) |
| 3.4.8 | `era:atoGradeAutomation` | ATO Grade of Automation | 1.1.1.3.13.1, 1.2.1.1.10.1 | CommonCharacteristicsSubset, RunningTrack | yes (atoGrade) |
| 3.4.8 | `era:atoSystemVersion` | ATO System version | 1.1.1.3.13.2, 1.2.1.1.10.2 | CommonCharacteristicsSubset, RunningTrack, VehicleType | yes (atoVersion) |
| 3.4.9 | `era:atoCommunicationSystem` | ATO communication system | 1.1.1.3.13.3, 1.2.1.1.10.3 | CommonCharacteristicsSubset, RunningTrack, VehicleType | yes (atoComm) |
| 3.4.10 | `era:bigMetalMass` | Big Metal Mass | 1.1.1.3.2.18, 1.2.1.1.1.18 | CommonCharacteristicsSubset, RunningTrack | yes (bigMetalMass) |
| 3.4.11 | `era:trainIntegrityOnBoardRequired` | Train integrity confirmation from on-board (not from driver) necessary for line access | 1.1.1.3.2.8, 1.2.1.1.1.8 | CommonCharacteristicsSubset, ETCS | yes (trainIntegrity) |
| 3.5.1 | `era:operatingLanguage` | Operating language | 1.1.0.0.1.2, 1.2.0.0.0.8 | InfrastructureElement | yes (operatingLanguage, on the section of line) |
