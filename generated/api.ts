/* eslint-disable */
/* tslint:disable */
// @ts-nocheck
/*
 * ---------------------------------------------------------------
 * ## THIS FILE WAS GENERATED VIA SWAGGER-TYPESCRIPT-API        ##
 * ##                                                           ##
 * ## AUTHOR: acacode                                           ##
 * ## SOURCE: https://github.com/acacode/swagger-typescript-api ##
 * ---------------------------------------------------------------
 */

/** What other users may see of a user: enough to pick them, nothing private. */
export interface UserSummary {
  /** @example "123e4567-e89b-12d3-a456-426614174000" */
  uuid: string;
  /** @example "jdoe" */
  username: string;
  /** @example "John Doe" */
  displayName?: string | null;
}

export interface User {
  /** @example "123e4567-e89b-12d3-a456-426614174000" */
  uuid: string;
  /** @example "admin" */
  username: string;
  /** @example "admin@example.com" */
  email: string;
  /** @example "John Doe" */
  displayName?: string | null;
  /** @example "USER" */
  role: "USER" | "ADMIN";
  /**
   * @format date-time
   * @example "2024-01-01T00:00:00.000Z"
   */
  createdAt: string;
}

/** Confirms deleting your own account. */
export interface DeleteAccountRequest {
  /**
   * Your current password.
   * @minLength 1
   * @maxLength 72
   * @example "secret123"
   */
  password: string;
}

/** One of your items. Only its author can see or change it. */
export interface Item {
  /** @example "123e4567-e89b-12d3-a456-426614174000" */
  uuid: string;
  /** @example "My first item" */
  title: string;
  /** @example "This is the content of my first item." */
  content: string;
  /**
   * @format date-time
   * @example "2024-01-01T00:00:00.000Z"
   */
  createdAt: string;
  /**
   * When the item was last changed; its creation time if it never was.
   * @format date-time
   * @example "2024-01-02T00:00:00.000Z"
   */
  updatedAt: string;
}

export interface ItemCreateRequest {
  /**
   * @minLength 3
   * @maxLength 128
   * @example "My first item"
   */
  title: string;
  /**
   * @minLength 3
   * @maxLength 10000
   * @example "This is the content of my first item."
   */
  content: string;
}

/** Changes to an item. Fields left out stay as they are. */
export interface ItemUpdateRequest {
  /**
   * @minLength 3
   * @maxLength 128
   * @example "My edited item"
   */
  title?: string;
  /**
   * @minLength 3
   * @maxLength 10000
   * @example "This is the edited content of my item."
   */
  content?: string;
}

export interface RegisterRequest {
  /**
   * @minLength 3
   * @maxLength 64
   * @example "newuser"
   */
  username: string;
  /**
   * @minLength 6
   * @maxLength 72
   * @example "secret123"
   */
  password: string;
  /**
   * @format email
   * @maxLength 128
   * @pattern ^(.+)@(.+)\.(.+)$
   * @example "user@example.com"
   */
  email: string;
  /**
   * @maxLength 64
   * @example "John Doe"
   */
  displayName?: string | null;
}

export interface AuthResponse {
  /** @example "eyJhbGciOiJI..." */
  accessToken: string;
  /**
   * @format double
   * @example 1772719299
   */
  accessTokenExpiresOn: number;
  /**
   * @format double
   * @example 1773324099
   */
  refreshTokenExpiresOn: number;
}

export interface LoginRequest {
  /**
   * @minLength 1
   * @maxLength 64
   * @example "admin"
   */
  username: string;
  /**
   * @minLength 1
   * @maxLength 72
   * @example "admin"
   */
  password: string;
}

export type QueryParamsType = Record<string | number, any>;
export type ResponseFormat = keyof Omit<Body, "body" | "bodyUsed">;

export interface FullRequestParams extends Omit<RequestInit, "body"> {
  /** set parameter to `true` for call `securityWorker` for this request */
  secure?: boolean;
  /** request path */
  path: string;
  /** content type of request body */
  type?: ContentType;
  /** query params */
  query?: QueryParamsType;
  /** format of response (i.e. response.json() -> format: "json") */
  format?: ResponseFormat;
  /** request body */
  body?: unknown;
  /** base url */
  baseUrl?: string;
  /** request cancellation token */
  cancelToken?: CancelToken;
}

export type RequestParams = Omit<
  FullRequestParams,
  "body" | "method" | "query" | "path"
>;

export interface ApiConfig<SecurityDataType = unknown> {
  baseUrl?: string;
  baseApiParams?: Omit<RequestParams, "baseUrl" | "cancelToken" | "signal">;
  securityWorker?: (
    securityData: SecurityDataType | null,
  ) => Promise<RequestParams | void> | RequestParams | void;
  customFetch?: typeof fetch;
}

export interface HttpResponse<D extends unknown, E extends unknown = unknown>
  extends Response {
  data: D;
  error: E;
}

type CancelToken = Symbol | string | number;

export enum ContentType {
  Json = "application/json",
  JsonApi = "application/vnd.api+json",
  FormData = "multipart/form-data",
  UrlEncoded = "application/x-www-form-urlencoded",
  Text = "text/plain",
}

export class HttpClient<SecurityDataType = unknown> {
  public baseUrl: string = "/";
  private securityData: SecurityDataType | null = null;
  private securityWorker?: ApiConfig<SecurityDataType>["securityWorker"];
  private abortControllers = new Map<CancelToken, AbortController>();
  private customFetch = (...fetchParams: Parameters<typeof fetch>) =>
    fetch(...fetchParams);

  private baseApiParams: RequestParams = {
    credentials: "same-origin",
    headers: {},
    redirect: "follow",
    referrerPolicy: "no-referrer",
  };

  constructor(apiConfig: ApiConfig<SecurityDataType> = {}) {
    Object.assign(this, apiConfig);
  }

  public setSecurityData = (data: SecurityDataType | null) => {
    this.securityData = data;
  };

  protected encodeQueryParam(key: string, value: any) {
    const encodedKey = encodeURIComponent(key);
    return `${encodedKey}=${encodeURIComponent(typeof value === "number" ? value : `${value}`)}`;
  }

  protected addQueryParam(query: QueryParamsType, key: string) {
    return this.encodeQueryParam(key, query[key]);
  }

  protected addArrayQueryParam(query: QueryParamsType, key: string) {
    const value = query[key];
    return value.map((v: any) => this.encodeQueryParam(key, v)).join("&");
  }

  protected toQueryString(rawQuery?: QueryParamsType): string {
    const query = rawQuery || {};
    const keys = Object.keys(query).filter(
      (key) => "undefined" !== typeof query[key],
    );
    return keys
      .map((key) =>
        Array.isArray(query[key])
          ? this.addArrayQueryParam(query, key)
          : this.addQueryParam(query, key),
      )
      .join("&");
  }

  protected addQueryParams(rawQuery?: QueryParamsType): string {
    const queryString = this.toQueryString(rawQuery);
    return queryString ? `?${queryString}` : "";
  }

  private contentFormatters: Record<ContentType, (input: any) => any> = {
    [ContentType.Json]: (input: any) =>
      input !== null && (typeof input === "object" || typeof input === "string")
        ? JSON.stringify(input)
        : input,
    [ContentType.JsonApi]: (input: any) =>
      input !== null && (typeof input === "object" || typeof input === "string")
        ? JSON.stringify(input)
        : input,
    [ContentType.Text]: (input: any) =>
      input !== null && typeof input !== "string"
        ? JSON.stringify(input)
        : input,
    [ContentType.FormData]: (input: any) => {
      if (input instanceof FormData) {
        return input;
      }

      return Object.keys(input || {}).reduce((formData, key) => {
        const property = input[key];
        formData.append(
          key,
          property instanceof Blob
            ? property
            : typeof property === "object" && property !== null
              ? JSON.stringify(property)
              : `${property}`,
        );
        return formData;
      }, new FormData());
    },
    [ContentType.UrlEncoded]: (input: any) => this.toQueryString(input),
  };

  protected mergeRequestParams(
    params1: RequestParams,
    params2?: RequestParams,
  ): RequestParams {
    return {
      ...this.baseApiParams,
      ...params1,
      ...(params2 || {}),
      headers: {
        ...(this.baseApiParams.headers || {}),
        ...(params1.headers || {}),
        ...((params2 && params2.headers) || {}),
      },
    };
  }

  protected createAbortSignal = (
    cancelToken: CancelToken,
  ): AbortSignal | undefined => {
    if (this.abortControllers.has(cancelToken)) {
      const abortController = this.abortControllers.get(cancelToken);
      if (abortController) {
        return abortController.signal;
      }
      return void 0;
    }

    const abortController = new AbortController();
    this.abortControllers.set(cancelToken, abortController);
    return abortController.signal;
  };

  public abortRequest = (cancelToken: CancelToken) => {
    const abortController = this.abortControllers.get(cancelToken);

    if (abortController) {
      abortController.abort();
      this.abortControllers.delete(cancelToken);
    }
  };

  public request = async <T = any, E = any>({
    body,
    secure,
    path,
    type,
    query,
    format,
    baseUrl,
    cancelToken,
    ...params
  }: FullRequestParams): Promise<HttpResponse<T, E>> => {
    const secureParams =
      ((typeof secure === "boolean" ? secure : this.baseApiParams.secure) &&
        this.securityWorker &&
        (await this.securityWorker(this.securityData))) ||
      {};
    const requestParams = this.mergeRequestParams(params, secureParams);
    const queryString = query && this.toQueryString(query);
    const payloadFormatter = this.contentFormatters[type || ContentType.Json];
    const responseFormat = format || requestParams.format;

    return this.customFetch(
      `${baseUrl || this.baseUrl || ""}${path}${queryString ? `?${queryString}` : ""}`,
      {
        ...requestParams,
        headers: {
          ...(requestParams.headers || {}),
          ...(type && type !== ContentType.FormData
            ? { "Content-Type": type }
            : {}),
        },
        signal:
          (cancelToken
            ? this.createAbortSignal(cancelToken)
            : requestParams.signal) || null,
        body:
          typeof body === "undefined" || body === null
            ? null
            : payloadFormatter(body),
      },
    ).then(async (response) => {
      const r = response as HttpResponse<T, E>;
      r.data = null as unknown as T;
      r.error = null as unknown as E;

      const responseToParse = responseFormat ? response.clone() : response;
      const data = !responseFormat
        ? r
        : await responseToParse[responseFormat]()
            .then((data) => {
              if (r.ok) {
                r.data = data;
              } else {
                r.error = data;
              }
              return r;
            })
            .catch((e) => {
              r.error = e;
              return r;
            });

      if (cancelToken) {
        this.abortControllers.delete(cancelToken);
      }

      if (!response.ok) throw data;
      return data;
    });
  };
}

/**
 * @title insane-node-rest-api
 * @version 1.0.0
 * @license MIT
 * @baseUrl /
 * @contact lucasdee
 *
 * Template for a fully-typed REST API: Node.js, TypeScript, Express, Prisma (MySQL/MariaDB), tsoa (OpenAPI) and JWT auth with rotating refresh tokens. The backend of insane-react-pwa.
 */
export class Api<
  SecurityDataType extends unknown,
> extends HttpClient<SecurityDataType> {
  users = {
    /**
     * @description Lists other users, ordered by username, for example to pick one to share something with. Only uuid, username and display name are returned. You are never in the list.
     *
     * @tags Users
     * @name SearchUsers
     * @request GET:/users
     * @secure
     */
    searchUsers: (
      query?: {
        /**
         * Only users whose username or display name contains this, ignoring case.
         * @minLength 1
         * @maxLength 64
         */
        search?: string;
        /**
         * How many users to return, 20 by default.
         * @format int32
         * @min 1
         * @max 50
         */
        limit?: number;
        /**
         * How many users to skip, for paging.
         * @format int32
         * @min 0
         */
        offset?: number;
      },
      params: RequestParams = {},
    ) =>
      this.request<UserSummary[], any>({
        path: `/users`,
        method: "GET",
        query: query,
        secure: true,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Users
     * @name GetProfile
     * @request GET:/users/me
     * @secure
     */
    getProfile: (params: RequestParams = {}) =>
      this.request<User, void>({
        path: `/users/me`,
        method: "GET",
        secure: true,
        format: "json",
        ...params,
      }),

    /**
     * @description Deletes your account, after checking your password. With it go your items and all your sessions. This can't be undone. Access tokens already issued stay valid until they expire, but no longer find the account.
     *
     * @tags Users
     * @name DeleteAccount
     * @request DELETE:/users/me
     * @secure
     */
    deleteAccount: (data: DeleteAccountRequest, params: RequestParams = {}) =>
      this.request<void, void>({
        path: `/users/me`,
        method: "DELETE",
        body: data,
        secure: true,
        type: ContentType.Json,
        ...params,
      }),
  };
  items = {
    /**
     * @description Lists your items, newest first.
     *
     * @tags Items
     * @name ListItems
     * @request GET:/items
     * @secure
     */
    listItems: (params: RequestParams = {}) =>
      this.request<Item[], any>({
        path: `/items`,
        method: "GET",
        secure: true,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Items
     * @name CreateItem
     * @request POST:/items
     * @secure
     */
    createItem: (data: ItemCreateRequest, params: RequestParams = {}) =>
      this.request<Item, any>({
        path: `/items`,
        method: "POST",
        body: data,
        secure: true,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Items
     * @name GetItem
     * @request GET:/items/{itemUuid}
     * @secure
     */
    getItem: (itemUuid: string, params: RequestParams = {}) =>
      this.request<Item, void>({
        path: `/items/${itemUuid}`,
        method: "GET",
        secure: true,
        format: "json",
        ...params,
      }),

    /**
     * @description Changes your item's title and content. Fields left out stay as they are.
     *
     * @tags Items
     * @name UpdateItem
     * @request PATCH:/items/{itemUuid}
     * @secure
     */
    updateItem: (
      itemUuid: string,
      data: ItemUpdateRequest,
      params: RequestParams = {},
    ) =>
      this.request<Item, void>({
        path: `/items/${itemUuid}`,
        method: "PATCH",
        body: data,
        secure: true,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Items
     * @name DeleteItem
     * @request DELETE:/items/{itemUuid}
     * @secure
     */
    deleteItem: (itemUuid: string, params: RequestParams = {}) =>
      this.request<void, void>({
        path: `/items/${itemUuid}`,
        method: "DELETE",
        secure: true,
        ...params,
      }),
  };
  auth = {
    /**
     * No description
     *
     * @tags Auth
     * @name Register
     * @request POST:/auth/register
     */
    register: (data: RegisterRequest, params: RequestParams = {}) =>
      this.request<User, void>({
        path: `/auth/register`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Auth
     * @name Login
     * @request POST:/auth/login
     */
    login: (data: LoginRequest, params: RequestParams = {}) =>
      this.request<AuthResponse, void>({
        path: `/auth/login`,
        method: "POST",
        body: data,
        type: ContentType.Json,
        format: "json",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Auth
     * @name Refresh
     * @request POST:/auth/refresh
     */
    refresh: (params: RequestParams = {}) =>
      this.request<AuthResponse, void>({
        path: `/auth/refresh`,
        method: "POST",
        format: "json",
        ...params,
      }),

    /**
     * @description Ends the session identified by the refresh token cookie. No access token is needed, so a client whose access token has expired can still log out.
     *
     * @tags Auth
     * @name Logout
     * @request POST:/auth/logout
     */
    logout: (params: RequestParams = {}) =>
      this.request<void, void>({
        path: `/auth/logout`,
        method: "POST",
        ...params,
      }),

    /**
     * No description
     *
     * @tags Auth
     * @name RevokeExpiredTokens
     * @request POST:/auth/revoke-expired-tokens
     * @secure
     */
    revokeExpiredTokens: (params: RequestParams = {}) =>
      this.request<void, void>({
        path: `/auth/revoke-expired-tokens`,
        method: "POST",
        secure: true,
        ...params,
      }),
  };
}
