export const saveWithDuplicateWarning = async (save, source, confirm) => {
  let confirmedCodes = [];
  while (true) {
    try {
      await save({ ...source, confirmed_duplicate_codes: confirmedCodes });
      return true;
    } catch (error) {
      const data = error?.response?.data;
      if (data?.code !== 'DUPLICATE_ITEM_NAME' || !Array.isArray(data.duplicates) || !data.duplicates.length) throw error;
      if (!(await confirm(data.duplicates))) return false;
      confirmedCodes = data.duplicates.map((item) => String(item.stcode));
    }
  }
};
