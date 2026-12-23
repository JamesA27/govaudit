"""Maps lines of Monthly Treasury Statement Table 5 (by agency) to the budget functions of Table 9.

Treasury publishes outlays by purpose only as one total per function. The programs under each
function come from this mapping. Whatever it does not explain is shown on the site as an explicit
"Not itemized" line, never hidden.

A path is agency > ... > line. A segment ending in * matches every sibling with that prefix.
"""
DOD = "Department of Defense--Military Programs"
USDA, ED, DOE = "Department of Agriculture", "Department of Education", "Department of Energy"
HHS, DHS, HUD = "Department of Health and Human Services", "Department of Homeland Security", "Department of Housing and Urban Development"
DOI, DOJ, DOL = "Department of the Interior", "Department of Justice", "Department of Labor"
DOT, TRE, IND = "Department of Transportation", "Department of the Treasury", "Independent Agencies"
CMS, ACF = f"{HHS} > Centers for Medicare and Medicaid Services", f"{HHS} > Administration for Children and Families"
ETA, IRS = f"{DOL} > Employment and Training Administration", f"{TRE} > Internal Revenue Service"
SSA, UND = "Social Security Administration", "Undistributed Offsetting Receipts"

FUNCTIONS = {
    "Social Security": {
        "Retirement and survivors benefits": [f"{SSA} > Federal Old-Age and Survivors*"],
        "Disability benefits": [f"{SSA} > Federal Disability*"],
    },
    "Medicare": {
        "Hospital insurance (Part A)": [f"{CMS} > Federal Hospital Insurance Trust Fund"],
        "Doctors, outpatient and drugs (Parts B and D)": [f"{CMS} > Federal Supplementary*"],
        "Fraud and abuse control": [f"{CMS} > Health Care Fraud*"],
        "Premiums and other money paid in": [f"{HHS} > Proprietary Receipts from the Public"],
    },
    "Health": {
        "Medicaid": [f"{CMS} > Grants to States for Medicaid"],
        "Marketplace insurance subsidies": [f"{IRS} > Refundable Premium Tax Credits*"],
        "Medical research (NIH)": [f"{HHS} > National Institutes of Health"],
        "Children's Health Insurance Program": [f"{CMS} > Children's Health Insurance Fund"],
        "Federal retiree health insurance": ["Office of Personnel Management > Government Payment for Annuitants*"],
        "Military retiree health care": ["Other Defense Civil Programs > Retiree Health Care > Department of Defense Medicare*"],
        "Community health and workforce (HRSA)": [f"{HHS} > Health Resources*"],
        "Indian Health Service": [f"{HHS} > Indian Health Service"],
        "Disease control (CDC)": [f"{HHS} > Centers for Disease Control*"],
        "Mental health and addiction (SAMHSA)": [f"{HHS} > Substance Abuse*"],
        "Food, drug and workplace safety": [f"{HHS} > Food and Drug*", f"{USDA} > Food Safety*", f"{DOL} > Occupational*", f"{DOL} > Mine Safety*"],
        "Other CMS and HHS programs": [f"{CMS} > Other", f"{CMS} > State Grants*", f"{HHS} > Departmental Management", f"{HHS} > Agency for Healthcare*"],
    },
    "Net Interest": {
        "Interest on Treasury debt (gross)": [f"{TRE} > Interest on the Public Debt"],
        "Interest paid to the government's own trust funds": [f"{UND} > Interest Received by Trust Funds"],
        "Interest on tax refunds": [f"{IRS} > Refunding Internal Revenue*"],
        "Interest on credit programs": [f"{TRE} > Bureau of the Fiscal Service > Interest Paid to Credit*"],
        "Interest and other receipts collected": [f"{TRE} > Proprietary Receipts*"],
    },
    "National Defense": {
        "Operation and maintenance": [f"{DOD} > Operation and Maintenance"],
        "Military personnel": [f"{DOD} > Military Personnel"],
        "Weapons and equipment": [f"{DOD} > Procurement"],
        "Research and testing": [f"{DOD} > Research, Development*"],
        "Nuclear weapons (Energy Dept.)": [f"{DOE} > National Nuclear*"],
        "Military construction and housing": [f"{DOD} > Military Construction", f"{DOD} > Family Housing"],
        "Nuclear cleanup and other": [f"{DOE} > Environmental and Other Defense*"],
        "Working capital and trust funds": [f"{DOD} > Revolving*", f"{DOD} > Trust Funds"],
    },
    "Income Security": {
        "Food assistance (SNAP, school meals, WIC)": [f"{USDA} > Food and Nutrition Service"],
        "Federal civilian pensions": ["Office of Personnel Management > Civil Service Retirement and Disability Fund"],
        "Military pensions": ["Other Defense Civil Programs > Military Retirement > Military Retirement Fund"],
        "Supplemental Security Income": [f"{SSA} > Supplemental Security Income*"],
        "Earned Income Tax Credit": [f"{IRS} > Payment Where Earned Income*"],
        "Child Tax Credit": [f"{IRS} > Payment Where Child*"],
        "Housing assistance": [f"{HUD} > Public and Indian Housing Programs", f"{HUD} > Housing Programs > HUD Project*", f"{HUD} > Housing Programs > Housing for*", f"{HUD} > Community Planning and Development > Homeless*", f"{HUD} > Community Planning and Development > Home Investment*", f"{USDA} > Rural Housing Service > Rental*"],
        "Unemployment benefits": [f"{ETA} > Unemployment Trust Fund"],
        "Cash aid to families (TANF)": [f"{ACF} > Temporary Assistance*", f"{ACF} > Contingency Fund"],
        "Child care": [f"{ACF} > Child Care Entitlement*", f"{ACF} > Payments to States for the Child Care*"],
        "Child support, energy and refugee aid": [f"{ACF} > Payments to States for Child Support*", f"{ACF} > Low Income Home*", f"{ACF} > Refugee*"],
        "Railroad, private pension and injury programs": [f"{IND} > Railroad Retirement Board", f"{DOL} > Pension Benefit*", f"{DOL} > Office of Workers' Compensation Programs"],
    },
    "Veterans Benefits and Services": {
        "Compensation, pensions and other benefits": ["Department of Veterans Affairs > Benefits Programs"],
        "Medical care": ["Department of Veterans Affairs > Veterans Health Administration", "Department of Veterans Affairs > Joint DOD-VA*"],
        "Administration, IT and construction": ["Department of Veterans Affairs > Departmental Administration"],
        "Receipts and transfers": ["Department of Veterans Affairs > Proprietary*", "Department of Veterans Affairs > Intrabudgetary*"],
    },
    "Transportation": {
        "Highways": [f"{DOT} > Federal Highway Administration"],
        "Aviation (FAA)": [f"{DOT} > Federal Aviation Administration"],
        "Public transit": [f"{DOT} > Federal Transit Administration"],
        "Coast Guard": [f"{DHS} > United States Coast Guard"],
        "Airport security (TSA)": [f"{DHS} > Transportation Security Administration"],
        "Railroads": [f"{DOT} > Federal Railroad Administration"],
        "Road safety, maritime and other": [f"{DOT} > Office of the Secretary", f"{DOT} > Federal Motor*", f"{DOT} > National Highway*", f"{DOT} > Maritime*", f"{DOT} > Other", "National Aeronautics and Space Administration > Aeronautics"],
        "Receipts and transfers": [f"{DOT} > Proprietary*", f"{DOT} > Intrabudgetary*", f"{DOT} > Offsetting*"],
    },
    "Administration of Justice": {
        "Customs and Border Protection": [f"{DHS} > U.S. Customs*"],
        "Immigration and Customs Enforcement": [f"{DHS} > Immigration and Customs*"],
        "Prosecution, courts work and U.S. Marshals": [f"{DOJ} > Legal Activities*"],
        "FBI": [f"{DOJ} > Federal Bureau of Investigation"],
        "Federal courts": ["Judicial Branch"],
        "Federal prisons": [f"{DOJ} > Federal Prison*"],
        "Citizenship and Immigration Services": [f"{DHS} > Citizenship*"],
        "Drug, firearms and Secret Service agents": [f"{DOJ} > Drug Enforcement*", f"{DOJ} > Bureau of Alcohol*", f"{DHS} > United States Secret*"],
        "Grants to states and crime victims": [f"{DOJ} > Office of Justice Programs"],
        "Other Justice Department": [f"{DOJ} > General Administration", f"{DOJ} > Other", f"{DOJ} > Proprietary*", f"{DOJ} > Intrabudgetary*", f"{DOJ} > Offsetting*"],
    },
    "Education, Training, Employment, and Social Services": {
        "Federal student aid": [f"{ED} > Office of Federal Student Aid"],
        "Elementary and secondary schools": [f"{ED} > Office of Elementary*", f"{ED} > Office of Innovation*", f"{ED} > Office of English*"],
        "Special education and rehabilitation": [f"{ED} > Office of Special*"],
        "Head Start and family services": [f"{ACF} > Children and Families Services*", f"{ACF} > Social Services*", f"{HHS} > Administration for Community*"],
        "Foster care and adoption": [f"{ACF} > Payments to States for Foster*"],
        "Job training": [f"{ETA} > Training and Employment*", f"{ETA} > Office of Job Corps", f"{ETA} > Community Service*"],
        "Colleges and career education": [f"{ED} > Office of Postsecondary*", f"{ED} > Office of Vocational*"],
        "Arts, museums, libraries and service": [f"{IND} > Smithsonian*", f"{IND} > Corporation for*", f"{IND} > National Endowment*", f"{IND} > Institute of Museum*", "Legislative Branch > Library of Congress"],
        "Education Department overhead": [f"{ED} > Institute*", f"{ED} > Departmental*", f"{ED} > Other"],
        "Student loan receipts and transfers": [f"{ED} > Proprietary*", f"{ED} > Intrabudgetary*"],
    },
    "Community and Regional Development": {
        "Disaster relief (FEMA)": [f"{DHS} > Federal Emergency*"],
        "Disaster loans (SBA)": ["Small Business Administration > Disaster*"],
        "Community development grants": [f"{HUD} > Community Planning and Development > Community Development*"],
        "Tribal programs": [f"{DOI} > Indian Affairs"],
        "Economic and rural development": ["Department of Commerce > Economic Development*", f"{USDA} > Rural Development", f"{USDA} > Rural Utilities Service"],
    },
    "Natural Resources and Environment": {
        "Environmental Protection Agency": ["Environmental Protection Agency"],
        "Forest Service": [f"{USDA} > Forest Service"],
        "Army Corps of Engineers": ["Corps of Engineers"],
        "Parks and wildlife": [f"{DOI} > Fish and Wildlife*"],
        "Weather and oceans (NOAA)": ["Department of Commerce > National Oceanic*"],
        "Farmland conservation": [f"{USDA} > Natural Resources Conservation*"],
        "Water and geology": [f"{DOI} > Water and Science"],
        "Public lands and mining": [f"{DOI} > Land and Minerals*"],
        "Royalties and other receipts": [f"{DOI} > Proprietary*", f"{DOI} > Intrabudgetary*"],
    },
    "Agriculture": {
        "Farm payments and loans": [f"{USDA} > Farm Service Agency"],
        "Crop insurance": [f"{USDA} > Risk Management Agency"],
        "Other farm programs": [f"{USDA} > Other"],
        "Research, inspection and marketing": [f"{USDA} > Agricultural Research*", f"{USDA} > National Institute*", f"{USDA} > Animal and Plant*", f"{USDA} > Agricultural Marketing*"],
        "Receipts": [f"{USDA} > Proprietary*"],
    },
    "International Affairs": {
        "Embassies and diplomacy": ["Department of State > Administration of Foreign Affairs"],
        "Military aid": ["International Assistance Programs > International Security*"],
        "Development and disaster aid": ["International Assistance Programs > Agency for International*", "International Assistance Programs > Millennium*", "International Assistance Programs > Peace Corps"],
        "Global health": ["Department of State > Global Health*"],
        "Refugees, treaties and other State programs": ["Department of State > International*", "Department of State > Migration*", "Department of State > Other"],
        "Multilateral aid": ["International Assistance Programs > Multilateral*", "International Assistance Programs > International Monetary*"],
        "Foreign military sales (mostly self-funded)": ["International Assistance Programs > Military Sales*"],
        "Receipts and transfers": ["Department of State > Proprietary*", "Department of State > Intrabudgetary*"],
    },
    "General Science, Space, and Technology": {
        "Space (NASA)": ["National Aeronautics and Space Administration > Science", "National Aeronautics and Space Administration > Exploration", "National Aeronautics and Space Administration > Space*", "National Aeronautics and Space Administration > Cross*", "National Aeronautics and Space Administration > Other"],
        "National Science Foundation": ["National Science Foundation"],
        "Physics and basic energy science": [f"{DOE} > Energy Programs > Science"],
    },
    "General Government": {
        "Tax collection (IRS operations)": [f"{IRS} > Taxpayer Services", f"{IRS} > Enforcement", f"{IRS} > Operations Support"],
        "Congress": [f"Legislative Branch > {x}" for x in ["Senate", "House*", "Joint*", "Capitol*", "Congressional*", "Architect*", "Government*", "United States Tax*", "Other*"]],
        "Legal claims against the government": [f"{TRE} > Bureau of the Fiscal Service > Claims*"],
        "Mineral revenue shared with states": [f"{DOI} > Departmental Offices > Mineral*"],
        "Pandemic relief to states": [f"{TRE} > Departmental Offices > Coronavirus*"],
        "Treasury financial operations": [f"{TRE} > Bureau of the Fiscal Service > Financial*", f"{TRE} > Bureau of the Fiscal Service > Other"],
        "White House and federal property": ["Executive Office of the President", "General Services Administration"],
    },
    "Energy": {
        "Energy Department programs": [f"{DOE} > Energy Programs > {x}" for x in ["Energy*", "Fossil*", "Uranium*", "Advanced*", "Title*", "Other"]],
        "Public power": [f"{DOE} > Power*", f"{IND} > Tennessee*"],
        "Nuclear Regulatory Commission": [f"{IND} > Nuclear*"],
    },
    "Commerce and Housing Credit": {
        "Mortgage insurance (FHA, Ginnie Mae)": [f"{HUD} > Housing Programs > Credit Accounts", f"{HUD} > Government National*"],
        "Bank deposit insurance": [f"{IND} > Federal Deposit*", f"{IND} > National Credit*"],
        "Phone and internet subsidies (FCC)": [f"{IND} > Federal Communications*"],
        "Small business loans": ["Small Business Administration > Business*", "Small Business Administration > Salaries*"],
        "Census, standards and trade": ["Department of Commerce > Bureau*", "Department of Commerce > National Institute*", "Department of Commerce > International*"],
        "Postal Service": [f"{IND} > Postal Service"],
    },
    "Undistributed Offsetting Receipts": {
        "Agencies' payments into employee retirement": [f"{UND} > Employer Share*"],
        "Offshore oil and gas revenue": [f"{UND} > Rents*"],
        "Spectrum auctions and asset sales": [f"{UND} > Spectrum*", f"{UND} > Sale*"],
    },
}
SHORT = {
    "Education, Training, Employment, and Social Services": "Education and Social Services",
    "Veterans Benefits and Services": "Veterans",
    "Natural Resources and Environment": "Environment",
    "Community and Regional Development": "Disaster and Community Aid",
    "General Science, Space, and Technology": "Science and Space",
    "Administration of Justice": "Justice and Immigration",
    "Commerce and Housing Credit": "Commerce and Housing Credit",
    "Undistributed Offsetting Receipts": "Government-wide Receipts",
    "Health": "Medicaid and Health",
}
