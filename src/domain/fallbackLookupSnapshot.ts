/**
 * Built-in verified snapshot of the Google Doc Methylation SNP Lookup Sheet
 * (https://docs.google.com/document/d/1SSIe3hdgBTPPCxTSppzX54kc-QsyoMrHQveSapcnpf8/edit).
 *
 * The application ALWAYS attempts a live fetch from Google Docs first on every page load.
 * If the user is offline or the Google Doc's sharing permissions require sign-in before
 * "Anyone with the link: Viewer" is enabled, this verified snapshot ensures clients can
 * still annotate their raw genome immediately while seeing a clear live-sync status notice.
 */

import { parseLookupMarkdown } from './lookupDocParser';
import { LookupSheetTemplate } from './lookupTypes';

export const DEFAULT_GOOGLE_DOC_ID = '1SSIe3hdgBTPPCxTSppzX54kc-QsyoMrHQveSapcnpf8';
export const DEFAULT_GOOGLE_DOC_URL =
  'https://docs.google.com/document/d/1SSIe3hdgBTPPCxTSppzX54kc-QsyoMrHQveSapcnpf8/edit?tab=t.0#heading=h.hs3o4zu4c1yg';

export const BUILTIN_METHYLATION_DOC_MARKDOWN = `# **Methylation SNP Lookup Sheet**

FFC Gut-Cardio Genetics: Methylation and One-Carbon Metabolism · from the SNP Master Reference

### **How to look up a result**

1. Find the rsID in the report or raw data file (Ctrl+F works in both).

2. Find the same rsID below. Genes are grouped by pathway, in the same order as the doc.

3. Compare the two letters in the report with the Typical and Risk columns: two typical letters, one of each (one copy) or two risk letters (two copies).

4. If the letters in the report match neither column, swap each letter for its partner (A↔T, C↔G) and compare again. Raw data files from 23andMe and AncestryDNA report the genome’s forward strand, and genes on the reverse strand appear in complementary letters. Example: MTHFR rs1801133 C677T often appears as G/A in raw data, where G \\= C and A \\= T, so AA \\= TT.

### **Symbols and terms**

* ⚠ Strand-ambiguous: the two alleles are A/T or C/G, so swapping strands gives the same pair. Confirm the strand with the testing company before reading these.

* Rare: a rare pathogenic or acquired variant. These need clinical confirmation and specialist interpretation; a single copy usually causes no disease.

* Not established: the studies did not assign a risk allele. The two studied letters are listed so a result can still be matched to the chapter.

* Where the reference allele is also the risk allele (MTR rs2275565, MAT1A rs7087728, HNMT rs1050891), the typical and risk columns show the same letter: the common genotype carries the higher-risk finding and the variant allele is the lower-risk one.

* A risk allele refers to a specific outcome, such as higher homocysteine or lower enzyme activity, in the population studied. Nutrient status and lab markers show whether it is affecting the person now.

## **1\\. Generating and Distributing One-Carbon Units**

| Gene | rsID | Variant | Typical (wild type) | Risk allele | Genotypes | What the risk allele does |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **SHMT1** | **rs1979277** | p.Leu474Phe (C1420T) | Study alleles C/T | Not established | CC · CT · TT | Alters serine hydroxymethyltransferase in the serine-to-glycine step |
| **MTHFD1** | **rs2236225** | p.Arg653Gln (G1958A) | G | **A** | GG · GA · AA | Reduces stability of the MTHFD1 formyl-THF synthetase domain |
| **MTHFD1** | **rs1076991** | Promoter (−105C\\>T) | C | **T** | CC · CT · TT | T lowers promoter output (about 38% of the C allele in a reporter assay) |
| **MTHFD1L** | **rs6922269** | Intronic | G | **A** | GG · GA · AA | A tracked with higher coronary artery disease risk (intronic GWAS tag) |
| **MTHFR** | **rs1801133** | p.Ala222Val (C677T) | C | **T** | CC · CT · TT | T makes a thermolabile, lower-activity enzyme; TT raises homocysteine most when folate or riboflavin is low |
| **MTHFR** | **rs1801131** | p.Glu429Ala (A1298C) | A | **C** | AA · AC · CC | C lowers activity in the regulatory domain; larger effect combined with C677T |
| **MTHFR** | **rs2066470** | p.Pro39= (c.117C\\>T; older c.129C\\>T) | Study alleles C/T | Not established | CC · CT · TT | Synonymous; no amino acid change, separate from C677T |
| **MTHFR** | **rs3737965** | Noncoding (MTHFR 5′ region; CLCN6 intron 1\\) | Study alleles C/T | Not established | CC · CT · TT | Noncoding promoter-region marker; homocysteine results vary by cohort |
| **MTHFR** | **rs17421511** | Intronic (intron 4\\) | Study alleles C/T | Not established | CC · CT · TT | Independent intronic serum folate signal at the MTHFR locus, separate from the C677T effect |
| **DHFR** | **rs70991108** | 19-bp deletion, intron 1 | Study alleles ins/del | Not established | ins/ins · ins/del · del/del | Intronic deletion; unmetabolised folic acid and red-cell folate effects depend on intake |
| **MTHFS** | **rs622506** | Intronic | Study alleles T/G | Not established | TT · TG · GG | Intronic folate-network marker in the folinic acid recycling enzyme |
| **SLC19A1** | **rs1051266** | p.His27Arg (80G\\>A / 80A\\>G) | Study alleles A/G | Not established | AA · AG · GG | Alters the reduced folate carrier; effect direction varies with genotype and intake |
| **SARM1 (SLC46A1 region)** | **rs9909629 ⚠** | SARM1 locus near SLC46A1 | Study alleles A/T | Not established | AA · AT · TT | Maps to SARM1 beside the proton-coupled folate transporter |
| **SLC46A1** | **c.1082-1G\\>A (rs80338775) Rare** | Splice acceptor | G | **A** | GG · GA · AA | Rare; biallelic loss causes hereditary folate malabsorption |
| **FPGS** | **rs1544105** | Promoter | Study alleles C/T | Not established | CC · CT · TT | Promoter variant where T carriers showed lower FPGS expression |
| **GGH** | **rs3758149** | Promoter (-401C\\>T) | Study alleles C/T | Not established | CC · CT · TT | Promoter variant in gamma-glutamyl hydrolase, which trims folate polyglutamates |
| **GGH** | **rs4617146** | Noncoding | Study alleles C/T | Not established | CC · CT · TT | Folate-network marker in gamma-glutamyl hydrolase reported alongside homocysteine and DNA methylation measures |

## **2\\. Vitamin B12 Availability, Transport and Utilization**

| Gene | rsID | Variant | Typical (wild type) | Risk allele | Genotypes | What the risk allele does |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **FUT2** | **rs601338** | p.Trp154Ter (G428A, W143X) | G | **A** | GG · GA · AA | A creates a stop codon; AA is non-secretor, with higher haptocorrin-bound B12 |
| **FUT2** | **rs1047781** | p.Ile140Phe (legacy c.385A\\>T, p.Ile129Phe) | A | **T** | AA · AT · TT | Weakens FUT2 activity to give the weak secretor phenotype common in East Asian ancestry |
| **FUT2** | **rs602662** | p.Gly258Ser | Study alleles G/A | Not established | GG · GA · AA | Common FUT2 missense tied to serum B12 |
| **FUT2** | **rs516246** | Intronic (intron 1\\) | Study alleles C/T | Not established | CC · CT · TT | Intronic tag in linkage with secretor alleles |
| **CUBN** | **rs1801222** | p.Phe253Ser | Study alleles T/C | Not established | TT · TC · CC | Common cubilin missense linked to serum B12 and homocysteine |
| **CUBN** | **rs11254363** | Intronic (intron 14\\) | Study alleles T/C | Not established | TT · TC · CC | Intronic cubilin tag with a serum B12 association |
| **TCN1** | **rs34324219** | p.Asp301Tyr | Study alleles G/T | Not established | GG · GT · TT | Alters haptocorrin; Asp301 allele carries higher serum B12 |
| **TCN1** | **rs526934** | Intronic | Study alleles T/C | Not established | TT · TC · CC | Noncoding haptocorrin marker with a weaker B12 signal than rs34324219 and only partial linkage with it |
| **TCN2** | **rs1801198 ⚠** | p.Arg259Pro (legacy C776G, P259R) | Study alleles C/G | Not established | CC · CG · GG | Common transcobalamin missense; holotranscobalamin findings are mixed |
| **TCN2** | **rs1131603** | p.Leu376Ser | Study alleles T/C | Not established | TT · TC · CC | Transcobalamin missense where the C (Ser376) allele tracked with higher serum B12 |
| **TCN2** | **rs9606756** | p.Ile23Val | Study alleles A/G | Not established | AA · AG · GG | Transcobalamin signal-region missense reported in B12 and one-carbon studies |
| **CD320** | **rs2336573** | p.Gly220Arg | Study alleles G/A | Not established | GG · GA · AA | Missense in the transcobalamin receptor linked to serum B12 |
| **MMACHC** | **rs371753672 Rare** | p.Arg206Gln (c.617G\\>A) | G | **A** | GG · GA · AA | Rare cblC missense linked to circulating B12 |
| **MMACHC** | **rs4660306 ⚠** | 3′ UTR (PRDX1 intron) | Study alleles T/A | Not established | TT · TA · AA | Homocysteine-associated tag in the MMACHC 3′ UTR |
| **MMACHC** | **c.271dup (rs398124292) Rare** | p.Arg91LysfsTer14 (c.271dupA) | Reference | **dup** | ref/ref · ref/dup · dup/dup | Rare; biallelic carriers develop cblC disease |
| **MTR** | **rs1805087** | p.Asp919Gly (A2756G) | Study alleles A/G | Not established | AA · AG · GG | Common methionine synthase missense; homocysteine effect depends on folate and B12 |
| **MTR** | **rs2275565** | MTR locus | G (reference) | **G** | GG · GT · TT | G is the reference allele; T was associated with slightly lower total homocysteine |
| **MTRR** | **rs1801394** | p.Ile22Met (A66G) | A | **G** | AA · AG · GG | G alters methionine synthase reductase, which reactivates MTR; effect depends on B12 and riboflavin |
| **MTRR** | **rs1532268** | p.Ser175Leu (C524T) | C | **T** | CC · CT · TT | Methionine synthase reductase missense studied in folate and choline work |
| **MTRR** | **rs1802059** | p.Ala637= (c.1911G\\>A) | Study alleles G/A | Not established | GG · GA · AA | Synonymous MTRR change with no validated direction |
| **MMUT** | **rs1141321** | p.Arg532His | Study alleles G/A | Not established | GG · GA · AA | Common methylmalonyl-CoA mutase missense and cis-eQTL |

## **3\\. Choline, Betaine and Alternative Remethylation**

| Gene | rsID | Variant | Typical (wild type) | Risk allele | Genotypes | What the risk allele does |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **CHDH** | **rs9001** | Coding (+318A\\>C) | Study alleles A/C | Not established | AA · AC · CC | C carriers resisted organ dysfunction on a controlled low-choline diet |
| **CHDH** | **rs12676** | Coding (+432G\\>T) | G | **T** | GG · GT · TT | T raised organ dysfunction risk during choline depletion in premenopausal women |
| **BHMT** | **rs3733890** | p.Arg239Gln (legacy G742A) | Study alleles G/A | Not established | GG · GA · AA | Alters BHMT kinetics; associations vary with choline intake |
| **PEMT** | **rs12325817** | Promoter (-744G\\>C) | G | **C** | GG · GC · CC | C lowers oestrogen-responsive promoter activity; C carriers, especially women, are more vulnerable to low choline |
| **PEMT** | **rs7946** | p.Val212Met (legacy V175M) | G | **A** | GG · GA · AA | A (Met) lowers PEMT activity; linked to liver fat |
| **PEMT** | **rs4646343** | Intronic (intron 1\\) | Study alleles C/T | Not established | CC · CT · TT | Intronic PEMT candidate with limited dietary association data |
| **PEMT** | **rs2278952** | Promoter-adjacent | Study alleles C/T | Not established | CC · CT · TT | Promoter-adjacent PEMT marker genotyped in the controlled choline depletion trial |
| **FMO3** | **rs2266782** | p.Glu158Lys | Study alleles G/A | Not established | GG · GA · AA | Lowers FMO3 activity substrate-dependently, especially in cis with Glu308Gly |
| **FMO3** | **rs2266780** | p.Glu308Gly | Study alleles A/G | Not established | AA · AG · GG | Reduces FMO3 activity mainly in cis with Glu158Lys |
| **FMO3** | **rs1736557** | p.Val257Met | Study alleles G/A | Not established | GG · GA · AA | Substrate-dependent change in FMO3 activity |

## **4\\. SAM Production and Methylation Regulation**

| Gene | rsID | Variant | Typical (wild type) | Risk allele | Genotypes | What the risk allele does |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **MAT1A** | **rs3851059** | 3′ downstream region | G | **A** | GG · GA · AA | Noncoding marker; vascular associations depend on B-vitamin status |
| **MAT1A** | **rs7087728** | 3′ UTR | G (reference) | **G** | GG · GA · AA | G is the reference allele; GA and AA had lower odds of hypertension and stroke than GG (Boston Puerto Rican cohort) |
| **MAT1A** | **rs2993763** | p.Tyr377= (c.1131C\\>T) | Study alleles C/T | Not established | CC · CT · TT | Synonymous tag of a functional MAT1A site |
| **MAT1A** | **rs4934028** | Intron 5 (c.549+1150C\\>T) | Study alleles C/T | Not established | CC · CT · TT | Deep intronic tag SNP without direct enzyme or cardiovascular data of its own |
| **GNMT** | **rs9296404** | 5′ region (CNPY3–GNMT) | Study alleles T/C | Not established | TT · TC · CC | Strong signal for the homocysteine rise after a methionine load |
| **GNMT** | **rs10948059** | 5′ UTR (c.-45C\\>T) | Study alleles C/T | Not established | CC · CT · TT | Liver and lipid associations; buffering direction unresolved |
| **AHCY** | **rs13043752** | p.Arg38Trp (c.112C\\>T) | Study alleles C/T | Not established | CC · CT · TT | Common AHCY missense with uncertain function |
| **NNMT** | **rs694539** | Intronic (5′ region) | Study alleles C/T (G/A on minus strand) | Not established | CC · CT · TT | Linked to homocysteine in family studies; NNMT spends SAM clearing nicotinamide |

## **5\\. Methylation Demand, Histamine and Vascular Reactivity**

| Gene | rsID | Variant | Typical (wild type) | Risk allele | Genotypes | What the risk allele does |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **COMT** | **rs4680** | p.Val158Met (Val108Met in S-COMT) | G | **A** | GG · GA · AA | A (Met) lowers COMT stability and activity; heterozygotes are intermediate |
| **COMT** | **rs6269** | Intronic (c.1-98A\\>G, MB-COMT 5′ region) | Study alleles A/G | Not established | AA · AG · GG | A sits on low-expression haplotypes; read with rs4633, rs4818 and rs4680 |
| **COMT** | **rs4633** | p.His62= (c.186C\\>T) | Study alleles C/T | Not established | CC · CT · TT | Synonymous tag of rs4680 Met |
| **COMT** | **rs4818 ⚠** | p.Leu136= (c.408C\\>G) | Study alleles C/G | Not established | CC · CG · GG | C forms the stable mRNA loop that lowers COMT translation |
| **HNMT** | **rs11558538** | p.Thr105Ile (c.314C\\>T) | C | **T** | CC · CT · TT | Ile105 lowers HNMT activity and stability |
| **HNMT** | **rs1050891** | 3′ UTR (939A\\>G) | A (reference) | **A** | AA · AG · GG | A is the reference allele (939A\\>G); 939A showed lower mRNA stability and HNMT activity than 939G |
| **HNMT** | **rs2071048** | Promoter (−1637T\\>C) | Study alleles T/C | Not established | TT · TC · CC | 5′ flanking variant positioned to tune HNMT transcription |
| **AOC1** | **rs10156191** | p.Thr16Met (c.47C\\>T) | C | **T** | CC · CT · TT | T (Met16) associates with lower serum DAO activity |
| **AOC1** | **rs1049742** | p.Ser332Phe (c.995C\\>T) | C | **T** | CC · CT · TT | T (Phe332) associates with lower serum DAO activity |
| **AOC1** | **rs1049793** | p.His645Asp (c.1933C\\>G; His664Asp on alternate transcript) | C | **G** | CC · CG · GG | G (Asp645) linked to reduced DAO activity |
| **AOC1** | **rs2052129** | Promoter (c.-691G\\>T) | G | **T** | GG · GT · TT | T reduces AOC1 promoter activity and serum DAO |
| **AOC1** | **rs2268999** | Intronic | A | **T** | AA · AT · TT | T tracks with lower DAO expression and serum DAO activity |
| **AOC1** | **rs2071514** | p.Ala443= (c.1329G\\>A) | Study alleles G/A | Not established | GG · GA · AA | Synonymous; minor A allele marks better-preserved DAO activity |
| **AOC1** | **rs1049748** | p.Pro574= (c.1722T\\>C) | Study alleles T/C | Not established | TT · TC · CC | Synonymous; minor C allele marks better-preserved DAO activity |
| **AOC1** | **rs2071517** | 3′ UTR (c.\\*102G\\>A) | Study alleles G/A | Not established | GG · GA · AA | Minor A allele marks better-preserved DAO activity |
| **ASMT** | **rs4446909** | Promoter | A | **G** | AA · AG · GG | G associated with lower ASMT transcript and melatonin synthesis |
| **ASMT** | **rs5989681** | Promoter | C | **G** | CC · CG · GG | G tracks with lower ASMT transcript alongside rs4446909 |
| **MAOA** | **uVNTR** | Promoter 30 bp repeat | 3.5R or 4R (high activity) | **3R (low activity)** | 3R · 3R/4R · 4R (males hemizygous) | 3R transcribes less than 3.5R or 4R; not a single-letter SNP |
| **PNMT** | **rs3764351** | Promoter (G−367A) | G | **A** | GG · GA · AA | A loses SP1 and EGR1 binding and lowers PNMT promoter output |
| **PNMT** | **rs876493** | Promoter (G−161A) | G | **A** | GG · GA · AA | A creates a SOX17 site that represses PNMT promoter activity |
| **MAOA** | **rs6323** | p.Arg297= (c.891G\\>T) | Study alleles G/T | Not established | GG · GT · TT (males hemizygous) | Synonymous; studied for enzyme activity and exercise adrenaline response |
| **MAOA** | **rs1137070** | p.Asp470= (c.1410T\\>C) | Study alleles C/T | Not established | CC · CT · TT (males hemizygous) | Synonymous; expression links vary with sample |
| **MAOA** | **rs909525** | Intronic (c.306+527C\\>T) | Study alleles C/T | Not established | CC · CT · TT (males hemizygous) | Intronic MAOA marker often used as a uVNTR proxy |
| **MAOA** | **rs2064070 ⚠** | 3′ flanking (downstream of MAOA) | Study alleles A/T | Not established | AA · AT · TT (males hemizygous) | MAOA-region panel marker |
| **MAOA** | **rs2072743** | Intronic (c.1107-407T\\>C) | Study alleles T/C | Not established | TT · TC · CC (males hemizygous) | Intronic MAOA marker with expression associations |
| **MAOA** | **rs1800464 Rare** | Missense, codon 129 (R129W in study notation) | Study alleles C/T | Not established | CC · CT · TT (males hemizygous) | Rare missense |
| **MAOA** | **rs1799835** | p.Phe314Val (c.940T\\>G; V314F in study notation) | Study alleles T/G | Not established | TT · TG · GG (males hemizygous) | Missense; monomorphic in the studied cohort |
| **MAOB** | **rs1799836** | Intron 13 (A644G) | Study alleles A/G | Not established | AA · AG · GG (males hemizygous) | Intronic MAOB marker tied to platelet MAO-B activity and putaminal dopamine turnover |

## **6\\. Transsulfuration, Sulfur Metabolism and Redox Defence**

| Gene | rsID | Variant | Typical (wild type) | Risk allele | Genotypes | What the risk allele does |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **CBS** | **rs234706** | p.Tyr233= (c.699C\\>T; forward G/A) | Study alleles C/T | Not established | CC · CT · TT | Synonymous; 699T tracks with modestly lower homocysteine |
| **CBS** | **rs234709** | Intronic | T | **C** | CC · CT · TT | Lead CBS signal; C associates with higher homocysteine |
| **CBS** | **rs234713** | Intronic | Study alleles G/A | Not established | GG · GA · AA | CBS locus marker appearing in multilocus homocysteine models |
| **CBS** | **rs2851391** | Intronic | C | **T** | CC · CT · TT | T associates with higher homocysteine and CBS expression changes |
| **CBS** | **rs5742905 Rare** | p.Ile278Thr (c.833T\\>C) | T | **C** | TT · TC · CC | Rare B6-responsive CBS deficiency allele; recessive |
| **CTH** | **rs1021737** | p.Ser403Ile (c.1208G\\>T) | G | **T** | GG · GT · TT | T (Ile403) linked to higher homocysteine and mild cystathioninuria |
| **GCLC** | **rs17883901** | Promoter (−129C\\>T) | C | **T** | CC · CT · TT | −129T lowers GCLC promoter activity, the rate-limiting step of glutathione synthesis |
| **GCLM** | **rs41303970** | Promoter (−588C\\>T) | C | **T** | CC · CT · TT | −588T lowers GCLM promoter activity and glutathione-synthesis capacity |
| **CBS** | **rs121964962 (c.919G\\>A) Rare** | p.Gly307Ser (G307S) | G | **A** | GG · GA · AA | Rare B6-nonresponsive CBS deficiency allele; recessive |

## **7\\. Epigenetic Regulation and Cardiovascular Biology**

| Gene | rsID | Variant | Typical (wild type) | Risk allele | Genotypes | What the risk allele does |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **DNMT1** | **rs2228611** | p.Pro463= (c.1389A\\>G) | Study alleles A/G | Not established | AA · AG · GG | Synonymous case-control marker |
| **DNMT3B** | **rs2424913** | Intron 4 (c.307-49C\\>T; legacy promoter −149C\\>T) | Study alleles C/T | Not established | CC · CT · TT | T reported with higher promoter activity |
| **DNMT3A** | **rs147001633 (p.Arg882His) Rare** | p.Arg882His (c.2645G\\>A) | G | **A** | GG · GA · AA (usually somatic, by VAF) | Acquired hotspot that drives clonal haematopoiesis; reported as VAF |
| **TET2** | **Acquired loss-of-function variants Rare** | Truncating and missense (somatic) | Germline reference sequence | **Variant-specific** | Reported as VAF | Acquired loss of TET2 drives clonal haematopoiesis and IL-1β signalling; reported as VAF |

## **Related Genes and Biomarker Loci**

| Gene | rsID | Variant | Typical (wild type) | Risk allele | Genotypes | What the risk allele does |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **CPS1** | **rs1047891** | p.Thr1406Asn (c.4217C\\>A; Thr1412Asn) | Study alleles C/A | Not established | CC · CA · AA | A (Asn) associates with higher glycine and lower homocysteine |
| **MMAA** | **rs2270655** | p.Gln363His (c.1089G\\>C) | G | **C** | GG · GC · CC | C (His363) associates with lower serum B12 |
| **ABCD4** | **rs3742801** | p.Glu368Lys (c.1102G\\>A) | A | **G** | GG · GA · AA | G (Glu368) associates with lower serum B12 |
| **CLYBL** | **rs41281112** | p.Arg259Ter (c.775C\\>T) | C | **T** | CC · CT · TT | T is loss of function; TT has markedly lower serum B12 |
| **FUT6** | **rs778805** | p.Pro124Ser (P124S) | Study alleles C/T (G/A forward) | Not established | CC · CT · TT | FUT6 fucosyltransferase missense with a serum B12 signal |
| **FTCD** | **rs2277820** | Intronic (c.54+12G\\>A) | Study alleles G/A | Not established | GG · GA · AA | Folate entry from histidine; candidate homocysteine link |
| **TRDMT1** | **rs56077122** | Intronic (near CUBN) | Study alleles A/C | Not established | AA · AC · CC | Secondary serum B12 signal near CUBN |
| **GATM** | **rs9806699** | Non-coding expression marker | Study alleles G/A | Not established | GG · GA · AA | Statin-related GATM expression marker |

*Markers that appear only in the SelfDecode public report cross-reference are not listed. Dosing and supplementation decisions are individual and are guided by the coach or primary care provider.*`;

export function getBuiltinMethylationLookupTemplate(statusNotice?: string): LookupSheetTemplate {
  return parseLookupMarkdown(BUILTIN_METHYLATION_DOC_MARKDOWN, {
    docId: DEFAULT_GOOGLE_DOC_ID,
    sourceUrl: DEFAULT_GOOGLE_DOC_URL,
    sourceKind: 'builtin-snapshot',
    statusNotice,
  });
}
