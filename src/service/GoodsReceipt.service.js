import { requestService as api } from "./Request.service"
const API_URL = {
  API_MANAGE: `/goodsreceipt/manage.php`,
  API_SEARCH: `/goodsreceipt/search.php`,

  API_GETCODE: `/goodsreceipt/get-doc-code.php`,
};

const GoodsReceiptService = () => {

  const create = (parm = {}, config = {}) => api.post(`${API_URL.API_MANAGE}`, parm, config);
  const cancel = (code, config = {}) => api.delete(`${API_URL.API_MANAGE}?code=${encodeURIComponent(code)}`, config);
  const get = (code, config = {}) => api.get(`${API_URL.API_MANAGE}?code=${encodeURIComponent(code)}`, config);

  const code = (config = {}) => api.get(`${API_URL.API_GETCODE}`, config);

  const search = (parm = {}, config = {}) => api.post(`${API_URL.API_SEARCH}`, parm, {...config, cancle: true});


  return {
    create,
    cancel,
    get,

    code,

    search,
  };
};

export default GoodsReceiptService;