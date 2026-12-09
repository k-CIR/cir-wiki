---
title: Working Locally
---

In order to work with PET data locally, you might need to mount the file servers for access to files and scripts, and download and install Flexiview for access to PET data records. 

# Locate your data

If you have started a project more recently, data should be primarily stored on [SPICE](../../SPICE/index.md) and can be downloaded [using the provided instructions](../../SPICE/04_download_your_data.md). Data from older projects is either stored in Flexiview, or can be found on Alfred. Instructions on how to [mount drives like Alfred](01_Mounting.md) and how to [use Flexiview](02_Flexiview.md) can be found on these pages. 

# Mount necessary network drives
Some tools, like Solena, require the user to map the correct network drives containing custom matlab scripts. Information on the different network drives can be foud [here](01_Mounting.md)

# Pick your analysis and preprocessing tools
## PETPrep
[PETPrep](https://petprep.readthedocs.io/en/latest/) is a BIDS App that can automatically preprocess PET data. PETPrep can be run locally as a Docker container, provided you have a BIDS dataset with at least one T1-weighted MRI image per subject. To start running PETPrep, you will first have to convert your data to BIDS format. Instructions on [which software to use](03_file_conversion_tools.md) and how to [run BIDS conversion locally](04_file_conversion.md) can be found on the Wiki pages. 

If you want to run an old version of PETPrep (petprep_hmc and petprep_extract_tacs), documentation can be found [here](05_pet_bids_apps.md)

## Solena 
If you do not want to use BIDS Apps, BMIC also provides access to a matlab based software called Solena. Instructions for how to [set up Solena](06_Solena_setup.md) and [run Solena](07_Using_solena.md) can be found on the respective wikipages. 

