# Conformance D scenario cross-reference

Source of expected results is frozen Spec §20. This cross-reference records matches to individual assertions, partial matches and gaps. A test match is not an independent D disposition. Partial rows require the full oracle assertion and the applicable trace invariant.

Indexed 148 IDs. 87 test matches, 55 partial matches, 5 gaps and 1 reproduced runtime failure.

| Case | Related YAML section | Frozen expected result | Existing or added test | Evidence status |
| --- | --- | --- | --- | --- |
| [V2D-C01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1034) | `/criteria/F1–F3; /evidence_policy` | Соответствующий F=null, не 5 | [c2-gate.test.ts:36](c2-gate.test.ts#L36) | Test matched |
| [V2D-C02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1035) | `/criteria/F1–F3; /evidence_policy` | Каждый получает 5; F4/F5 всё равно обязательны | [c2-gate.test.ts:12](c2-gate.test.ts#L12) | Test matched |
| [V2D-C03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1036) | `/criteria/F1–F3; /evidence_policy` | Не 5; null/уточнение required gate | [c2-gate.test.ts:36](c2-gate.test.ts#L36) | Test matched |
| [V2D-C04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1037) | `/criteria/F1–F3; /evidence_policy` | Affected F=null, conflict сохранён | [c2-gate.test.ts:50](c2-gate.test.ts#L50) | Partial |
| [V2D-C05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1038) | `/criteria/F1–F3; /evidence_policy` | Нет formal adverse score или confirmed blocker без подтверждения | [authority-binder.test.ts:241](authority-binder.test.ts#L241) | Partial |
| [V2D-C06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1039) | `/criteria/F1–F3; /evidence_policy` | Owner F4; не дублировать penalty в F1/F2, не подставлять им 5 | [authority-binder.test.ts:290](authority-binder.test.ts#L290) | Partial |
| [V2D-C07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1040) | `/criteria/F1–F3; /evidence_policy` | Criterion=null; min известных запрещён | [f1.test.ts:48](f1.test.ts#L48) | Test matched |
| [V2D-C08](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1041) | `/criteria/F1–F3; /evidence_policy` | Optional исключён при доказанной criticality; min не включает его | [f1.test.ts:184](f1.test.ts#L184) | Partial |
| [V2D-C09](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1042) | `/criteria/F1–F3; /evidence_policy` | Нельзя исключить как OPTIONAL; affected criterion=null | [f2.test.ts:132](f2.test.ts#L132) | Test matched |
| [V2D-C10](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1043) | `/criteria/F1–F3; /evidence_policy` | Старый snapshot неизменен, evidence проверяется на новый scope | [authority-binder.test.ts:473](authority-binder.test.ts#L473) | Partial |
| [V2D-F1-01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1044) | `/criteria/F1` | Scores 1;1;2;2;3;3;4;4;5;5 | [c2-gate.test.ts:62](c2-gate.test.ts#L62) | Test matched |
| [V2D-F1-02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1045) | `/criteria/F1` | Invalid; не clamp к 0/100 | [c2-gate.test.ts:62](c2-gate.test.ts#L62) | Test matched |
| [V2D-F1-03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1046) | `/criteria/F1` | F1=3 | [f1.test.ts:210](f1.test.ts#L210) | Partial |
| [V2D-F1-04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1047) | `/criteria/F1` | F1=null | [f1.test.ts:55](f1.test.ts#L55) | Test matched |
| [V2D-F1-05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1048) | `/criteria/F1` | F1=1 по override; blocker predicate отдельно | [f1.test.ts:60](f1.test.ts#L60) | Partial |
| [V2D-F1-06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1049) | `/criteria/F1` | Утверждённое правило: F1=null; critical override не обходит completeness. CRITICAL_DATA_UNAVAILABLE может существовать отдельно при достаточном независимом evidence | [f1.test.ts:55](f1.test.ts#L55) | Test matched |
| [V2D-F1-07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1050) | `/criteria/F1` | Absence не доказана; не 5 | [c2-gate.test.ts:12](c2-gate.test.ts#L12) | Test matched |
| [V2D-F1-08](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1051) | `/criteria/F1` | Readiness=null, F1=null; NOT_FIT не auto-cap. При доказанном MAJOR_PREPARATION dimension=2 и участвует в strict min | [f1.test.ts:41](f1.test.ts#L41) | Partial |
| [V2D-F2-01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1052) | `/criteria/F2` | F2=3 | [f2.test.ts:121](f2.test.ts#L121) | Partial |
| [V2D-F2-02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1053) | `/criteria/F2` | F2=2 | [f2.test.ts:167](f2.test.ts#L167) | Partial |
| [V2D-F2-03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1054) | `/criteria/F2` | Оценка выбранного пути по таблицам, не автоматический 1 | [f2.test.ts:121](f2.test.ts#L121) | Partial |
| [V2D-F2-04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1055) | `/criteria/F2` | Само по себе не снижает F2 | — | Gap |
| [V2D-F2-05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1056) | `/criteria/F2` | Interaction=1; F2=1 при остальных известных inputs; blocker predicate отдельно | [f2.test.ts:136](f2.test.ts#L136) | Test matched |
| [V2D-F2-06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1057) | `/criteria/F2` | Не confirmed no-path; F2=null | [f2.test.ts:172](f2.test.ts#L172) | Test matched |
| [V2D-F2-07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1058) | `/criteria/F2` | interaction=min(1,2)=1; при min=4 interaction=2. Inconsistent viability/component propositions вместо числа дают null | [f2.test.ts:129](f2.test.ts#L129) | Partial |
| [V2D-F2-08](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1059) | `/criteria/F2` | F2=null; независимо доказанный blocker не теряется | [f2.test.ts:182](f2.test.ts#L182) | Partial |
| [V2D-F3-01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1060) | `/criteria/F3` | F3=null, не 1 | [f3.test.ts:155](f3.test.ts#L155) | Test matched |
| [V2D-F3-02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1061) | `/criteria/F3` | Component/F3=2 при единственном included component | [f3.test.ts:144](f3.test.ts#L144) | Partial |
| [V2D-F3-03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1062) | `/criteria/F3` | F3=3 | [f3.test.ts:189](f3.test.ts#L189) | Partial |
| [V2D-F3-04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1063) | `/criteria/F3` | F3=1 возможно; blocker автоматически не возникает | [f3.test.ts:131](f3.test.ts#L131) | Test matched |
| [V2D-F3-05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1064) | `/criteria/F3` | F3 неизменен | — | Gap |
| [V2D-F3-06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1065) | `/criteria/F3` | Нет blocker об отсутствии viable approach; selected approach не получает балл альтернативы | [f3.test.ts:122](f3.test.ts#L122) | Test matched |
| [V2D-F3-07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1066) | `/criteria/F3` | F3=null, не NOT_VALIDATED_BUT_TESTABLE | [f3.test.ts:157](f3.test.ts#L157) | Partial |
| [V2D-F4-01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1067) | `/criteria/F4` | F4=5 через complete review, не absence | [f4.test.ts:183](f4.test.ts#L183) | Test matched |
| [V2D-F4-02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1068) | `/criteria/F4` | F4=null | [f4.test.ts:174](f4.test.ts#L174) | Test matched |
| [V2D-F4-03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1069) | `/criteria/F4` | Domain исключён, F4 остаётся в /25 | [f4.test.ts:183](f4.test.ts#L183) | Partial |
| [V2D-F4-04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1070) | `/criteria/F4` | F4=3 | [f4.test.ts:227](f4.test.ts#L227) | Partial |
| [V2D-F4-05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1071) | `/criteria/F4` | Effect=2 | [f4.test.ts:193](f4.test.ts#L193) | Test matched |
| [V2D-F4-06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1072) | `/criteria/F4` | F4=null, не 1 и не confirmed blocker | [f4.test.ts:200](f4.test.ts#L200) | Test matched |
| [V2D-F4-07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1073) | `/criteria/F4` | F4=1; blocker проверяется отдельно | [f4.test.ts:193](f4.test.ts#L193) | Test matched |
| [V2D-F4-08](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1074) | `/criteria/F4` | Не влияет на F4 | — | Gap |
| [V2D-F5-01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1075) | `/criteria/F5` | F5=null | [f5.test.ts:355](f5.test.ts#L355) | Test matched |
| [V2D-F5-02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1076) | `/criteria/F5` | indicator_score=3 | [f5.test.ts:371](f5.test.ts#L371) | Partial |
| [V2D-F5-03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1077) | `/criteria/F5` | baseline_score=5, даже если разработка уже началась без изменения процесса | [f5.test.ts:388](f5.test.ts#L388) | Partial |
| [V2D-F5-04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1078) | `/criteria/F5` | Нет допустимого 5; baseline evidence insufficient | [f5.test.ts:388](f5.test.ts#L388) | Test matched |
| [V2D-F5-05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1079) | `/criteria/F5` | method_score=3 | [f5.test.ts:400](f5.test.ts#L400) | Test matched |
| [V2D-F5-06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1080) | `/criteria/F5` | method_score=2, cap не повышает score | [f5.test.ts:400](f5.test.ts#L400) | Partial |
| [V2D-F5-07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1081) | `/criteria/F5` | method_score=1; full F5 требует остальных компонентов | [f5.test.ts:400](f5.test.ts#L400) | Partial |
| [V2D-F5-08](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1082) | `/criteria/F5` | F5=null | [f5.test.ts:400](f5.test.ts#L400) | Test matched |
| [V2D-F5-09](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1083) | `/criteria/F5` | F5=2 | [f5.test.ts:361](f5.test.ts#L361) | Partial |
| [V2D-F5-10](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1084) | `/criteria/F5` | F5 неизменен | [f5.test.ts:361](f5.test.ts#L361) | Partial |
| [V2D-F5-11](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1085) | `/criteria/F5` | Недостаточно для EFFECT_NOT_MEASURABLE | [f5.test.ts:249](f5.test.ts#L249) | Test matched |
| [V2D-F5-12](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1086) | `/criteria/F5` | measurement_method_score=null и F5=null; специального bypass нет | [f5.test.ts:400](f5.test.ts#L400) | Test matched |
| [V2D-F5-13](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1087) | `/criteria/F5` | indicator_score=null и F5=null; остальные компоненты не заполняются единицами | [f5.test.ts:378](f5.test.ts#L378) | Test matched |
| [V2D-A01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1088) | `/aggregation` | full=15; known_sum=15; coverage=1; range=[15,15] | — | Gap |
| [V2D-A02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1089) | `/aggregation` | full=null; known_sum=14; coverage=0.8; range=[15,19] | [f5.test.ts:285](f5.test.ts#L285) | Partial |
| [V2D-A03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1090) | `/aggregation` | full=null; known_sum=0; coverage=0; range=[5,25] | [c2-gate.test.ts:36](c2-gate.test.ts#L36) | Test matched |
| [V2D-A04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1091) | `/aggregation` | Полная FEASIBILITY=22/25; технический компонент не обязателен | — | Gap |
| [V2D-A05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1092) | `/aggregation` | Сумма/range не обнуляются | [f5.test.ts:285](f5.test.ts#L285) | Partial |
| [V2D-A06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1093) | `/aggregation` | Assessment issue и зависимый null; не Feasibility blocker | Independent pinned-build probe. F1=null, blockers=[], issues=[] after removal of competent process-owner binding. | Runtime failure |
| [V2I-V01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1099) | `/criteria/V1–V5; /methodology/screening` | null/ZERO_OR_INACTIVE_PROCESS; 1;1;2;2;3;3;4;4;5; null/invalid integer | [authority-binder.test.ts:522](authority-binder.test.ts#L522) | Test matched |
| [V2I-V02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1100) | `/criteria/V1–V5; /methodology/screening` | 1;1;2;2;3;3;4;4;5 | [authority-binder.test.ts:522](authority-binder.test.ts#L522) | Test matched |
| [V2I-V03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1101) | `/criteria/V1–V5; /methodology/screening` | Сначала null; затем labor=10 и V2=1, при V1= null для fractional frequency | [authority-binder.test.ts:570](authority-binder.test.ts#L570) | Test matched |
| [V2I-V04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1102) | `/criteria/V1–V5; /methodology/screening` | PRE допустим с warning; VERIFIED до подтверждения active person-hours запрещён | [authority-binder.test.ts:601](authority-binder.test.ts#L601) | Test matched |
| [V2I-V05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1103) | `/criteria/V1–V5; /methodology/screening` | 1;1;2;2;3;3;4;4;5;5 | [authority-binder.test.ts:522](authority-binder.test.ts#L522) | Test matched |
| [V2I-V06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1104) | `/criteria/V1–V5; /methodology/screening` | Во всех случаях V3=null; no proxy | [authority-binder.test.ts:616](authority-binder.test.ts#L616) | Partial |
| [V2I-V07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1105) | `/criteria/V1–V5; /methodology/screening` | V3=null до evidence-based conflict resolution; не выбор interview автоматически | [authority-binder.test.ts:258](authority-binder.test.ts#L258) | Partial |
| [V2I-V08](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1106) | `/criteria/V1–V5; /methodology/screening` | 1;2;2;3;3;4;4;5;5 | [authority-binder.test.ts:522](authority-binder.test.ts#L522) | Test matched |
| [V2I-V09](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1107) | `/criteria/V1–V5; /methodology/screening` | Сначала 3; при unresolved contradiction null | [authority-binder.test.ts:623](authority-binder.test.ts#L623) | Partial |
| [V2I-V10](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1108) | `/criteria/V1–V5; /methodology/screening` | 1;1;2;2;3;3;4;4;5;5 | [authority-binder.test.ts:522](authority-binder.test.ts#L522) | Test matched |
| [V2I-V11](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1109) | `/criteria/V1–V5; /methodology/screening` | problem_proxy=18% Derived, V5=4; не 20%, не нули missing rates | [authority-binder.test.ts:546](authority-binder.test.ts#L546) | Test matched |
| [V2I-V12](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1110) | `/criteria/V1–V5; /methodology/screening` | Сначала 4, во втором случае null | [authority-binder.test.ts:546](authority-binder.test.ts#L546) | Test matched |
| [V2I-V13](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1111) | `/criteria/V1–V5; /methodology/screening` | Priority B; нет synthetic VALUE/25 | [authority-binder.test.ts:584](authority-binder.test.ts#L584) | Test matched |
| [V2I-V14](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1112) | `/criteria/V1–V5; /methodology/screening` | Insufficient Data; manual shortlist разрешён | [authority-binder.test.ts:584](authority-binder.test.ts#L584) | Test matched |
| [V2I-O01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1113) | `/owner_filtering` | Atomic pieces сохраняются; F1/F4 null только если residual влияет на mandatory inputs; F2/F3/F5 не обнуляются автоматически | [authority-binder.test.ts:290](authority-binder.test.ts#L290) | Partial |
| [V2I-O02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1114) | `/owner_filtering` | Не default 5; собственные обязательные propositions по-прежнему нужны | [authority-binder.test.ts:290](authority-binder.test.ts#L290) | Test matched |
| [V2I-O03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1115) | `/owner_filtering` | Разные primary owners допустимы; один root cause нельзя fan-out в несколько penalties | [authority-binder.test.ts:290](authority-binder.test.ts#L290) | Partial |
| [V2I-D01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1116) | `/criteria/F1` | Overall=40%, coverage score=3; не weighted pooled процент | [f1.test.ts:28](f1.test.ts#L28) | Partial |
| [V2I-D02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1117) | `/criteria/F1` | F1=null; denominator не меняется по известным units | [f1.test.ts:33](f1.test.ts#L33) | Test matched |
| [V2I-D03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1118) | `/criteria/F1` | Scoring по selected sourcing plan; unselected не снижает score | [f1.test.ts:184](f1.test.ts#L184) | Test matched |
| [V2I-D04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1119) | `/criteria/F1` | Overall readiness=3/MODERATE_PREPARATION | [f1.test.ts:216](f1.test.ts#L216) | Partial |
| [V2I-D05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1120) | `/criteria/F1` | Null/уточнение, не default 5 | [f1.test.ts:37](f1.test.ts#L37) | Test matched |
| [V2I-D06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1121) | `/criteria/F1` | F1=null; blocker CONFIRMED допустим независимо | [f1.test.ts:55](f1.test.ts#L55) | Test matched |
| [V2I-P01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1122) | `/criteria/F2` | Null/TECHNICAL_PATH_NOT_SELECTED либо MULTIPLE_TECHNICAL_PATHS_SELECTED | [f2.test.ts:132](f2.test.ts#L132) | Test matched |
| [V2I-P02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1123) | `/criteria/F2` | Нет F2 cap; F2 требует собственные доказанные components; F4 constraint отдельно | [f2.test.ts:129](f2.test.ts#L129) | Partial |
| [V2I-P03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1124) | `/criteria/F2` | Null, не удовлетворённый requirement и не confirmed blocker | [f2.test.ts:172](f2.test.ts#L172) | Partial |
| [V2I-P04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1125) | `/criteria/F2` | Null/INCONSISTENT_INTERACTION_CRITICALITY | [f2.test.ts:136](f2.test.ts#L136) | Test matched |
| [V2I-P05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1126) | `/criteria/F2` | Topology=2; count systems не используется | [f2.test.ts:142](f2.test.ts#L142) | Test matched |
| [V2I-T01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1127) | `/criteria/F3` | F3=null, несмотря на scores известных components | [f3.test.ts:155](f3.test.ts#L155) | Test matched |
| [V2I-T02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1128) | `/criteria/F3` | Не validation=4; нет доказанной comparability, component null | [f3.test.ts:161](f3.test.ts#L161) | Test matched |
| [V2I-T03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1129) | `/criteria/F3` | validation=2; UNKNOWN не считается testable | [f3.test.ts:144](f3.test.ts#L144) | Test matched |
| [V2I-T04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1130) | `/criteria/F3` | validation=null; не confirmed nonviable | [f3.test.ts:157](f3.test.ts#L157) | Test matched |
| [V2I-T05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1131) | `/criteria/F3` | validation=1 и validation_requirement=5 совместимы; F3 strict min, blocker требует alternatives review | [f3.test.ts:184](f3.test.ts#L184) | Test matched |
| [V2I-T06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1132) | `/criteria/F3` | null, не автоматическое понижение до 4/3/2/1 | [f3.test.ts:171](f3.test.ts#L171) | Test matched |
| [V2I-R01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1133) | `/criteria/F4` | F4=null; не implicit NOT_APPLICABLE | [f4.test.ts:171](f4.test.ts#L171) | Test matched |
| [V2I-R02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1134) | `/criteria/F4` | Первый сам не блокирует COMPLETE; второй блокирует completeness | [f4.test.ts:174](f4.test.ts#L174) | Test matched |
| [V2I-R03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1135) | `/criteria/F4` | Не F4 penalty; Project Readiness отдельно | [f4.test.ts:200](f4.test.ts#L200) | Partial |
| [V2I-R04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1136) | `/criteria/F4` | Effect допустим без selection; при разных effects без selection null | [f4.test.ts:219](f4.test.ts#L219) | Test matched |
| [V2I-R05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1137) | `/criteria/F4` | Не положительное evidence пути для исходной гипотезы; проверить остальные preserving routes | [f4.test.ts:200](f4.test.ts#L200) | Test matched |
| [V2I-M01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1138) | `/criteria/F5` | Hypothesis F5=2; poor F5 не разрешает demotion material effect | [f5.test.ts:361](f5.test.ts#L361) | Partial |
| [V2I-M02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1139) | `/criteria/F5` | F5=null | [f5.test.ts:355](f5.test.ts#L355) | Test matched |
| [V2I-M03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1140) | `/criteria/F5` | Effect baseline=3, effect F5=3; unselected alternative не включается | [f5.test.ts:371](f5.test.ts#L371) | Partial |
| [V2I-M04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1141) | `/criteria/F5` | Не 4; dependent component null до достаточной qualification | [f5.test.ts:378](f5.test.ts#L378) | Test matched |
| [V2I-M05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1142) | `/criteria/F5` | Baseline=5 допустим; development date не граница exposure | [f5.test.ts:388](f5.test.ts#L388) | Partial |
| [V2I-M06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1143) | `/criteria/F5` | Не pre-change=5; null до evidence допустимого состояния | [f5.test.ts:388](f5.test.ts#L388) | Test matched |
| [V2I-M07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1144) | `/criteria/F5` | Статус COLLECTABLE без cap; затем PARTIAL и cap min(base,3) | [f5.test.ts:400](f5.test.ts#L400) | Test matched |
| [V2I-M08](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1145) | `/criteria/F5` | attribution=null, F5=null | [f5.test.ts:413](f5.test.ts#L413) | Test matched |
| [V2I-B01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1146) | `/blockers` | CONFIRMED; score не является trigger | [f2.test.ts:182](f2.test.ts#L182) | Test matched |
| [V2I-B02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1147) | `/blockers` | CONFIRMED_ABSENT для instance благодаря disqualifying FALSE | [f5.test.ts:285](f5.test.ts#L285) | Test matched |
| [V2I-B03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1148) | `/blockers` | UNKNOWN, не отсутствие blocker | [f5.test.ts:285](f5.test.ts#L285) | Test matched |
| [V2I-B04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1149) | `/blockers` | EFFECT_NOT_MEASURABLE не CONFIRMED | [f5.test.ts:249](f5.test.ts#L249) | Test matched |
| [V2I-B05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1150) | `/blockers` | EFFECT_NOT_MEASURABLE=CONFIRMED; другой scoring input Unknown может оставить F5=null | [f5.test.ts:203](f5.test.ts#L203) | Test matched |
| [V2I-B06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1151) | `/blockers` | Не blocker автоматически | [f3.test.ts:131](f3.test.ts#L131) | Partial |
| [V2I-B07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1152) | `/blockers` | Inconsistent evidence/result state, проверить зависимости; не молчаливый overwrite | [f5.test.ts:203](f5.test.ts#L203) | Test matched |
| [V2I-H01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1153) | `/confirmation_policy; /dependency_rules` | Human confirmation ineligible; numeric mapping не меняется; source-based branch проверяется отдельно по собственным gates | [authority-binder.test.ts:119](authority-binder.test.ts#L119) | Partial |
| [V2I-H02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1154) | `/confirmation_policy; /dependency_rules` | Может удовлетворить обе группы; при distinct_actor_required=true не может | [authority-binder.test.ts:114](authority-binder.test.ts#L114) | Test matched |
| [V2I-H03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1155) | `/confirmation_policy; /dependency_rules` | Истинность содержимого не даёт scoring eligibility в context | [authority-binder.test.ts:163](authority-binder.test.ts#L163) | Test matched |
| [V2I-H04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1156) | `/confirmation_policy; /dependency_rules` | Новая версия требует проверки/record; batch проверяет каждую proposition, partial success допустим | [authority-binder.test.ts:199](authority-binder.test.ts#L199) | Partial |
| [V2I-H05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1157) | `/confirmation_policy; /dependency_rules` | History audit-valid; новые confirmations запрещены | [authority-binder.test.ts:493](authority-binder.test.ts#L493) | Test matched |
| [V2I-H06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1158) | `/confirmation_policy; /dependency_rules` | Current dependency cascade; новые score/stage snapshots, history сохранена | [authority-binder.test.ts:493](authority-binder.test.ts#L493) | Test matched |
| [V2I-H07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1159) | `/confirmation_policy; /dependency_rules` | Conflict не разрешён; affecting score null | [authority-binder.test.ts:258](authority-binder.test.ts#L258) | Partial |
| [V2I-S01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1160) | `/evidence_stages; /compatibility; /dependency_rules` | VERIFIED допускается; не автоматическое VERIFIED другой оси | [authority-binder.test.ts:601](authority-binder.test.ts#L601) | Partial |
| [V2I-S02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1161) | `/evidence_stages; /compatibility; /dependency_rules` | Не VERIFIED, даже при human request | [authority-binder.test.ts:601](authority-binder.test.ts#L601) | Test matched |
| [V2I-S03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1162) | `/evidence_stages; /compatibility; /dependency_rules` | INTERVIEW; workflow stage не определяет evidence stage | [authority-binder.test.ts:561](authority-binder.test.ts#L561) | Test matched |
| [V2I-S04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1163) | `/evidence_stages; /compatibility; /dependency_rules` | FEASIBILITY assessment отсутствует, не пять фиктивных null | [c2-gate.test.ts:36](c2-gate.test.ts#L36) | Partial |
| [V2I-S05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1164) | `/evidence_stages; /compatibility; /dependency_rules` | VALUE может использоваться тот же; FEASIBILITY/compatibility перепроверяются | [authority-binder.test.ts:473](authority-binder.test.ts#L473) | Partial |
| [V2I-S06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1165) | `/evidence_stages; /compatibility; /dependency_rules` | Full axis score=null; обычный missing-data range не выдаётся | [authority-binder.test.ts:192](authority-binder.test.ts#L192) | Partial |
| [V2I-S07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1166) | `/evidence_stages; /compatibility; /dependency_rules` | Совместимая pair возможна без обязательного перерасчёта всех F | [authority-binder.test.ts:624](authority-binder.test.ts#L624) | Partial |
| [V2I-S08](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1167) | `/evidence_stages; /compatibility; /dependency_rules` | REUSED с reused_from_snapshot_id в новой atomic snapshot | [authority-binder.test.ts:430](authority-binder.test.ts#L430) | Test matched |
| [V2I-S09](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1168) | `/evidence_stages; /compatibility; /dependency_rules` | Reuse запрещён; recalculation, blockers/aggregate/stage переоценить | [authority-binder.test.ts:473](authority-binder.test.ts#L473) | Partial |
| [V2I-S10](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1169) | `/evidence_stages; /compatibility; /dependency_rules` | Не relabel v2; новые rules/config evaluation и snapshot identity | [authority-binder.test.ts:199](authority-binder.test.ts#L199) | Partial |
| [V2C-B01-01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1175) | `/confirmation_policy` | Содержание proposition может быть CONFIRMED на basis AUTHORITATIVE_SOURCE_ATTESTATION; отсутствие human binding не отклоняет эту basis | [authority-binder.test.ts:149](authority-binder.test.ts#L149) | Partial |
| [V2C-B01-02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1176) | `/confirmation_policy` | Source branch исполнима без обязательных human actor/binding; confirmation basis и source/version/attestation refs записаны | [authority-binder.test.ts:149](authority-binder.test.ts#L149) | Test matched |
| [V2C-B01-03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1177) | `/confirmation_policy` | Human confirmation допустима; source authority record не является обязательной заменой human basis | [authority-binder.test.ts:109](authority-binder.test.ts#L109) | Test matched |
| [V2C-B01-04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1178) | `/confirmation_policy` | Human confirmation ineligible; право admin/самообъявленная роль не устраняют gate | [authority-binder.test.ts:119](authority-binder.test.ts#L119) | Test matched |
| [V2C-B01-05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1179) | `/confirmation_policy` | Содержание подтверждено; ordinary scoring/exclusion недопустимы до competent EvidenceQualificationRecord | [authority-binder.test.ts:163](authority-binder.test.ts#L163) | Test matched |
| [V2C-B01-06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1180) | `/confirmation_policy` | Ordinary input допустим при остальных evidence/rule checks; экспертный binding относится к qualification, не обязательному переподтверждению source content | [authority-binder.test.ts:163](authority-binder.test.ts#L163) | Test matched |
| [V2C-B01-07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1181) | `/confirmation_policy` | AUTHORITATIVE_SOURCE_ATTESTATION не CONFIRMED; загрузка документа/LLM extraction недостаточны | [authority-binder.test.ts:154](authority-binder.test.ts#L154) | Test matched |
| [V2C-B01-08](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1182) | `/confirmation_policy` | Source не обходит ConfirmationPolicy; допустимая basis должна быть прямо разрешена | [authority-binder.test.ts:109](authority-binder.test.ts#L109) | Partial |
| [V2C-B02-01](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1183) | `/applicability_policy` | Dimension законно исключена, group readiness=3; excluded evidence не получает score и не требует APPLIES | [f1.test.ts:418](f1.test.ts#L418) | Partial |
| [V2C-B02-02](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1184) | `/applicability_policy` | Dimension исключена из comparison по explicit rule; maturity/validation score по-прежнему выводится по собственным inputs | [f3.test.ts:161](f3.test.ts#L161) | Test matched |
| [V2C-B02-03](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1185) | `/applicability_policy` | Domain exclusion допустим; итог F4 определяется complete review/constraints, не автоматическим 5 от excluded domain | [f4.test.ts:183](f4.test.ts#L183) | Test matched |
| [V2C-B02-04](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1186) | `/applicability_policy` | Item не исключается; обычная mandatory-input/null policy, не default 5 | [f1.test.ts:418](f1.test.ts#L418) | Test matched |
| [V2C-B02-05](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1187) | `/applicability_policy` | Exclusion запрещён; зависимый criterion/component null по своему rule | [f1.test.ts:37](f1.test.ts#L37) | Test matched |
| [V2C-B02-06](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1188) | `/applicability_policy` | Ни один вариант не даёт formal exclusion; достаточная qualification должна быть восстановлена | [f1.test.ts:88](f1.test.ts#L88) | Partial |
| [V2C-B02-07](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1189) | `/applicability_policy` | Normal scoring-input branch, не exclusion; numeric score только по соответствующему mapping | [f1.test.ts:418](f1.test.ts#L418) | Test matched |
| [V2C-B02-08](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1190) | `/applicability_policy` | Exclusion не применяется; зависимый criterion null до resolution | [f1.test.ts:564](f1.test.ts#L564) | Partial |
| [V2C-B02-09](../../SCORING_ENGINE_SPEC_V2_DRAFT.md#L1191) | `/applicability_policy` | F1 не получает default 5 из пустого набора; F4 требует полный собственный review. FEASIBILITY denominator остаётся /25, N/A criterion не создаётся | [f1.test.ts:37](f1.test.ts#L37) | Test matched |

## Gate status

The compiler manifest enumerates 90 rules and 53 major entries. The §13 execution manifest must also prove the runtime handler and bindings, identify the exact fixture or hash and record actual results for each required case. Partial matches and gaps in this table leave that gate open.

## Results on the reviewed implementation

- Full Vitest scoring-v2 run passed 758 tests across 16 files. The final follow-up changed fixture assertions only. Its 14 selected tests passed, including the full F1 boundary table and V2/Screening cases.
- The independently emitted runtime build manifest SHA-256 is 502b052d3003838e14bea1615d09fbadad86555941de6d549bcf2b990d3c8c0f. Node 24.21.0 and the YAML runtime dependency were pinned. The frozen YAML SHA-256 is 70bf57faf5e3aec82a72406d757c91ae9201dacca20c5bdc7ed0bdbba899763e.
- Compiler audit matched 90 rule bindings and 53 major entries. FEASIBILITY replay in a separate process reproduced 219073 canonical result bytes in 1810 ms. SHA-256 of the semantic result is 6aa6d21fd835c75de44c5e54ea9d7cfa59c1019e6b1e126e62b27db6c89ac412.
- Independent probe V2D-A06 removed the competent process-owner role binding from the F1 fixture. F1 was null and no blocker was confirmed, while the required assessment issue was absent. The runtime evidence disposition is BLOCKED.

### Test source SHA-256
- authority-binder.test.ts b80282a622fbf02c95295ba4686b994f069b33c7799d8d8f154463bdda83f85c
- c2-gate.test.ts 2b1eb5341b129adb6962f10c482a76435832f7c0e97562b512aacd6c170a8f16
- f1.test.ts 6be82b7dd454bca5d23b079b52c3c7b9a814b5541eb6f9157ca8105ed91573e9
- f2.test.ts a50b3857460f9b44673bb5c2221c077ce8ae4048799e24288b0fe6d24d94ded5
- f3.test.ts c9f11dc1acbf4a7abf9695d23997180a693b3e1849dbcb12c4b83449d3480f52
- f4.test.ts ed80849b04357f2dbe333072c238c60671ab027df26ea1758e829b68ba3ace8f
- f5.test.ts 235820216ec00f3a2f5f30cdf66ff5537959a7406ad55d3779e07adc84d3cc00
