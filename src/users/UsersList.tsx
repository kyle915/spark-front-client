import SparkOverlay from "@/shared/SparkOverlay";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useForm } from "react-hook-form";
import { usePreloadedQuery } from "react-relay/hooks";
import type { PreloadedQuery } from "react-relay";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import DataTableRelay from "@shared/DataTableRelay";
import {
  useRelayPagination,
  type PageLoadedPayload,
} from "@/hooks/useRelayPagination";
import { UsersQuery } from "@/api/queries/UsersQuery";
import type { UsersQuery as UsersQueryType } from "@/api/queries/__generated__/UsersQuery.graphql";
import { userColumns } from "@utils/columns";
import type { UserRow } from "@/types/columnsTypes";
import FormInputText from "@shared/FormInputText";
import { useMutation } from "react-relay/hooks";
import { UpdateUserMutation } from "@/api/mutations/UpdateUserMutation";
import type { UpdateUserMutation as UpdateUserMutationType } from "@/api/mutations/__generated__/UpdateUserMutation.graphql";
import { ChangeUserPasswordMutation } from "@/api/mutations/ChangeUserPasswordMutation";
import type { ChangeUserPasswordMutation as ChangeUserPasswordMutationType } from "@/api/mutations/__generated__/ChangeUserPasswordMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import { fetchQuery, graphql } from "react-relay";
import type { GraphQLTaggedNode } from "react-relay";
import environment from "@api/relay/environment";
import { useAuthStore } from "@/store/authStore";
import { Funnel, FunnelXIcon, KeyIcon, Pencil } from "lucide-react";
import { canOfferSignIn } from "@/shared/ambassadorAppTools";
import { useAmbassadorsWhoSignIn } from "@/shared/ambassadorsWhoSignIn";
import FormInputPassword from "@/shared/FormInputPassword";

const PAGE_SIZE = 10;

type UsersTableContentProps = {
  /** Ambassadors who still sign in, by uuid. */
  stillSignIn: ReadonlySet<string>;
  queryReference: PreloadedQuery<UsersQueryType>;
  currentPage: number;
  pageSize: number;
  onNext: () => void;
  onPrevious: () => void;
  onGoToPage: (page: number) => void;
  onPageLoaded: (payload: PageLoadedPayload) => void;
  isNavigating: boolean;
  onEditUser: (user: UserRow) => void;
  onChangePassword: (user: UserRow) => void;
};

const UsersTableContent = ({
  stillSignIn,
  queryReference,
  currentPage,
  pageSize,
  onNext,
  onPrevious,
  onGoToPage,
  onPageLoaded,
  isNavigating,
  onEditUser,
  onChangePassword,
}: UsersTableContentProps) => {
  const data = usePreloadedQuery<UsersQueryType>(UsersQuery, queryReference);
  const connection = data.users;

  if (!connection) {
    return (
      <div className="spark-studio-banner is-warn">
        <span>User data is not available.</span>
      </div>
    );
  }

  return (
    <DataTableRelay<UserRow>
      connection={connection}
      columns={userColumns}
      currentPage={currentPage}
      pageSize={pageSize}
      onNext={onNext}
      onPrevious={onPrevious}
      onGoToPage={onGoToPage}
      isNavigating={isNavigating}
      onPageLoaded={onPageLoaded}
      customActions={{
        headerLabel: "Actions",
        render: (row) => (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="spark-btn-ghost !p-1.5"
              onClick={() => onEditUser(row)}
              aria-label="Edit user"
              title="Edit user"
            >
              <Pencil className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>

            {canOfferSignIn(row.role?.name, stillSignIn.has(row.uuid ?? "")) ? (
              <button
                type="button"
                className="spark-btn-ghost !p-1.5"
                onClick={() => onChangePassword(row)}
                aria-label="Change password"
                title="Change password"
              >
                <KeyIcon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ),
      }}
    />
  );
};

type UsersListInnerProps = {
  stillSignIn: ReadonlySet<string>;
  filters?: UsersQueryType["variables"]["filters"];
  onEditUser: (user: UserRow) => void;
  onChangePassword: (user: UserRow) => void;
  onReady?: (refreshFn: () => void) => void;
};

const UsersListInner = ({
  stillSignIn,
  filters,
  onEditUser,
  onReady,
  onChangePassword,
}: UsersListInnerProps) => {
  const {
    queryRef,
    displayPage,
    isNavigating,
    handlePageLoaded,
    goNext,
    goPrevious,
    goToPage,
    refresh,
  } = useRelayPagination<UsersQueryType>({
    query: UsersQuery,
    pageSize: PAGE_SIZE,
    initialVariables: { filters },
  });

  useEffect(() => {
    if (onReady) {
      onReady(refresh);
    }
  }, [onReady, refresh]);

  return (
    <Suspense fallback={<PanelSkeleton label="Loading users" />}>
      {queryRef ? (
        <UsersTableContent
          stillSignIn={stillSignIn}
          queryReference={queryRef}
          currentPage={displayPage}
          pageSize={PAGE_SIZE}
          onNext={goNext}
          onPrevious={goPrevious}
          onGoToPage={goToPage}
          isNavigating={isNavigating}
          onPageLoaded={handlePageLoaded}
          onEditUser={onEditUser}
          onChangePassword={onChangePassword}
        />
      ) : (
        <PanelSkeleton label="Loading users" />
      )}
    </Suspense>
  );
};

type RoleFilterOption = "all" | "AMBASSADOR" | "CLIENT" | "SPARK";
type RoleValue = Exclude<RoleFilterOption, "all">;

type FormValues = {
  name: string;
  email: string;
  role: RoleFilterOption | null;
  tenantId: string | null;
};

type EditUserFormValues = {
  firstName: string;
  lastName?: string | null;
  email: string;
  role: RoleValue | null;
  tenantId: string | null;
};

const normalizeRoleName = (name?: string | null): RoleValue | null => {
  if (!name) return null;
  const upper = name.toUpperCase();
  if (upper.includes("CLIENT")) return "CLIENT";
  if (upper.includes("AMBASSADOR")) return "AMBASSADOR";
  if (upper.includes("SPARK")) return "SPARK";
  return null;
};

type ChangePasswordFormValues = {
  password1: string;
  password2: string;
};

const UsersList = () => {
  const { tenantId } = useAuthStore();
  const location = useLocation();
  const [stillSignIn] = useAmbassadorsWhoSignIn();

  // Refresh list if navigated with refresh state
  useEffect(() => {
    if (location.state?.refresh && refreshListRef.current) {
      refreshListRef.current();
    }
  }, [location.state]);

  const { control, watch, reset } = useForm<FormValues>({
    defaultValues: {
      name: "",
      email: "",
      role: "all",
      tenantId: tenantId,
    },
  });

  const {
    control: editControl,
    handleSubmit: handleEditSubmit,
    reset: resetEditForm,
    watch: watchEdit,
    setValue: setEditValue,
    formState: { isSubmitting: isSaving },
  } = useForm<EditUserFormValues>({
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      role: "CLIENT",
      tenantId: "",
    },
  });

  const {
    control: passwordControl,
    handleSubmit: handlePasswordSubmit,
    reset: resetPasswordForm,
    watch: watchPassword,
    formState: { isSubmitting: isChangingPassword },
  } = useForm<ChangePasswordFormValues>({
    defaultValues: {
      password1: "",
      password2: "",
    },
  });

  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [passwordUser, setPasswordUser] = useState<UserRow | null>(null);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const refreshListRef = useRef<(() => void) | null>(null);
  const [profileFile, setProfileFile] = useState<File | null>(null);
  const [profilePreview, setProfilePreview] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [, setCurrentRoleLabel] = useState<string | null>(null);

  useEffect(() => {
    if (profileFile) {
      const url = URL.createObjectURL(profileFile);
      setProfilePreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setProfilePreview(editingUser?.image ?? null);
    return undefined;
  }, [profileFile, editingUser?.image]);

  const { showAlert } = useAlertStore();
  const [commitUpdate] =
    useMutation<UpdateUserMutationType>(UpdateUserMutation);
  const [commitChangePassword] = useMutation<ChangeUserPasswordMutationType>(
    ChangeUserPasswordMutation,
  );

  const selectedName = watch("name");
  const selectedEmail = watch("email");
  const selectedRole = watch("role") ?? "all";
  const selectedTenant = watch("tenantId");
  const editRole = watchEdit("role");
  const effectiveEditRole: RoleValue | null = editRole ?? null;

  useEffect(() => {
    if (effectiveEditRole !== "CLIENT") {
      setEditValue("tenantId", "");
    }
  }, [effectiveEditRole, setEditValue]);

  const GetUploadUrlQuery: GraphQLTaggedNode = graphql`
    query UsersList_GetUploadUrlQuery(
      $filePath: String!
      $contentType: String!
    ) {
      getUploadUrl(filePath: $filePath, contentType: $contentType) {
        uploadUrl
        blobName
      }
    }
  `;

  type GetUploadUrlQueryType = {
    response: {
      getUploadUrl: {
        uploadUrl: string;
        blobName: string;
      } | null;
    };
    variables: {
      filePath: string;
      contentType: string;
    };
  };

  const uploadProfileImage = async (file: File): Promise<string> => {
    const timestamp = Date.now();
    const fileName = `users/${timestamp}_${file.name}`;

    const uploadData = await fetchQuery<GetUploadUrlQueryType>(
      environment,
      GetUploadUrlQuery,
      {
        filePath: fileName,
        contentType: file.type,
      },
    ).toPromise();

    const uploadUrl = uploadData?.getUploadUrl?.uploadUrl;
    const blobName = uploadData?.getUploadUrl?.blobName;

    if (!uploadUrl || !blobName) {
      throw new Error("Unable to get upload URL.");
    }

    const uploadResponse = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });

    if (!uploadResponse.ok) {
      throw new Error(`Failed to upload file: ${file.name}`);
    }

    return blobName;
  };

  const filters = useMemo<UsersQueryType["variables"]["filters"]>(
    () => ({
      name: selectedName || undefined,
      email: selectedEmail || undefined,
      role: selectedRole === "all" || !selectedRole ? undefined : selectedRole,
      tenantId:
        selectedRole === "CLIENT" ? (selectedTenant ?? undefined) : undefined,
    }),
    [selectedEmail, selectedName, selectedRole, selectedTenant],
  );

  const hasActiveFilters = useMemo(() => {
    return Boolean(
      (filters?.name && filters.name.trim() !== "") ||
      (filters?.email && filters.email.trim() !== "") ||
      filters?.role ||
      filters?.tenantId,
    );
  }, [filters]);

  const listKey = `${selectedName}-${selectedEmail}-${selectedRole}-${
    selectedTenant ?? ""
  }-${refreshKey}`;

  const password1Value = watchPassword("password1");

  const closeModal = () => {
    if (isSaving || isUploading) return;
    setIsModalOpen(false);
    setEditingUser(null);
  };

  const closePasswordModal = () => {
    if (isChangingPassword) return;
    setIsPasswordModalOpen(false);
    setPasswordUser(null);
  };

  const handleEditUser = (user: UserRow) => {
    setEditingUser(user);
    const normalizedRole = normalizeRoleName(user.role?.name);
    resetEditForm({
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: normalizedRole,
      tenantId: normalizedRole === "CLIENT" ? tenantId || "" : "",
    });
    setProfileFile(null);
    setCurrentRoleLabel(user.role?.name ?? null);
    setIsModalOpen(true);
  };

  const handleChangePassword = (user: UserRow) => {
    setPasswordUser(user);
    resetPasswordForm({
      password1: "",
      password2: "",
    });
    setIsPasswordModalOpen(true);
  };

  const onSubmitEdit = async (values: EditUserFormValues) => {
    if (!editingUser?.id) return;
    // Preserve the user's EXISTING role — a name/email/photo edit must never
    // change it. The old code hardcoded "CLIENT", which the backend applies
    // (tenants/mutations.py update_user), silently demoting any edited SPARK
    // admin or ambassador to a client (and rebinding their tenant). Derive the
    // current role from the row; only client users need a tenantId (backend
    // requires it when the resolved role is CLIENT), and the edit form already
    // prefills tenantId with the active tenant for clients.
    const roleToSend: RoleValue | null = normalizeRoleName(
      editingUser.role?.name,
    );
    const tenantId =
      roleToSend === "CLIENT" ? values.tenantId || undefined : undefined;

    let imageBlob: string | undefined;
    try {
      if (profileFile) {
        setIsUploading(true);
        imageBlob = await uploadProfileImage(profileFile);
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Error uploading profile image";
      showAlert(message, "error");
      setIsUploading(false);
      return;
    }

    commitUpdate({
      variables: {
        input: {
          id: editingUser.id,
          firstName: values.firstName,
          lastName: values.lastName,
          email: values.email,
          // Omit role when unknown so the backend preserves it; never force one.
          ...(roleToSend ? { role: roleToSend } : {}),
          tenantId,
          image: imageBlob,
        },
      },
      onCompleted: (response) => {
        const payload = response.updateUser;
        if (payload?.success) {
          showAlert(payload.message ?? "User updated", "success");
          if (refreshListRef.current) {
            refreshListRef.current();
          } else {
            setRefreshKey((prev) => prev + 1);
          }
          closeModal();
        } else {
          showAlert(payload?.message ?? "Error updating user", "error");
        }
        setIsUploading(false);
      },
      onError: (error) => {
        showAlert(error.message, "error");
        setIsUploading(false);
      },
    });
  };

  const onSubmitPassword = async (values: ChangePasswordFormValues) => {
    if (!passwordUser?.id) return;

    // Return a Promise that SETTLES so react-hook-form clears isSubmitting
    // (which disables both modal buttons). The old executor never called
    // resolve, so on a failed mutation the modal latched disabled forever —
    // the user couldn't retry or cancel. Resolve in both handlers.
    return new Promise<void>((resolve) => {
      commitChangePassword({
        variables: {
          input: {
            id: passwordUser.id,
            password1: values.password1,
            password2: values.password2,
          },
        },
        onCompleted: (response) => {
          const payload = response.changeUserPassword;
          if (payload?.success) {
            showAlert(payload.message ?? "Password updated", "success");
            closePasswordModal();
          } else {
            showAlert(payload?.message ?? "Error updating password", "error");
          }
          resolve();
        },
        onError: (error) => {
          showAlert(error.message, "error");
          resolve();
        },
      });
    });
  };

  return (
    <Layout>
      <div className="space-y-5 w-full max-w-[1600px]">
        <SparkPageHeader
          eyebrow="System"
          title="Users"
          support="Filter and manage platform users, profile details, and passwords."
        />

        <div className="flex flex-col gap-4">
          <div className="spark-card">
            <div
              className="flex items-center justify-between gap-3 px-5 py-3.5"
              style={{ borderBottom: "1px solid var(--spark-border)" }}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className="p-1.5 rounded-lg"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  <Funnel size={15} strokeWidth={1.75} aria-hidden="true" />
                </div>
                <h2
                  className="text-sm font-semibold m-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  Filters
                </h2>
              </div>

              {hasActiveFilters ? (
                <button
                  type="button"
                  className="spark-btn-ghost text-xs !px-3 !py-1.5"
                  onClick={() => reset()}
                >
                  <FunnelXIcon className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Clear filters
                </button>
              ) : null}
            </div>
            <div className="px-5 py-4 flex flex-col gap-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <FormInputText
                  control={control}
                  name="name"
                  label="Filter by Name"
                  placeholder="Enter name"
                />
                <FormInputText
                  control={control}
                  name="email"
                  placeholder="e.g., demo@email.com"
                  label="Filter by Email"
                />
              </div>
            </div>
          </div>

          <UsersListInner
            key={listKey}
            stillSignIn={stillSignIn}
            filters={filters}
            onEditUser={handleEditUser}
            onChangePassword={handleChangePassword}
            onReady={(refreshFn) => {
              refreshListRef.current = refreshFn;
            }}
          />
        </div>
      </div>

      {isModalOpen && editingUser ? (
        <SparkOverlay
          onClose={closeModal}
          saving={isSaving || isUploading}
          size="lg"
          label="Edit User"
        >
          <div>
            <h3 className="font-bold text-lg mb-2" style={{ color: "var(--spark-text)" }}>
              Edit User
            </h3>
            <p className="text-sm mb-4" style={{ color: "var(--spark-text-secondary)" }}>
              Update the user details. Tenant is only required for Client role.
            </p>

            <form
              className="space-y-4"
              onSubmit={handleEditSubmit(onSubmitEdit)}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormInputText
                  control={editControl}
                  placeholder="Enter first name"
                  name="firstName"
                  label="First Name"
                  rules={{ required: "First name is required" }}
                />
                <FormInputText
                  control={editControl}
                  placeholder="Enter last name"
                  name="lastName"
                  label="Last Name"
                />
                <div className="md:col-span-2">
                  <FormInputText
                    control={editControl}
                    placeholder="demo@email.com"
                    name="email"
                    label="Email"
                    type="email"
                    rules={{ required: "Email is required" }}
                  />
                </div>

                <div className="md:col-span-2 space-y-2">
                  <label
                    htmlFor="edit-user-profile-image"
                    className="block text-xs font-medium"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    Profile image
                  </label>
                  <input
                    id="edit-user-profile-image"
                    type="file"
                    accept="image/*"
                    className="spark-input w-full rounded-lg px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:px-2.5 file:py-1 file:text-xs file:font-medium file:bg-[rgba(var(--spark-ink-rgb),0.08)] file:text-[var(--spark-text)] file:cursor-pointer cursor-pointer"
                    onChange={(e) =>
                      setProfileFile(e.target.files?.[0] ?? null)
                    }
                  />
                  {profilePreview ? (
                    <div className="pt-2 flex items-center gap-3">
                      <div
                        className="w-16 h-16 rounded-full overflow-hidden shrink-0"
                        style={{
                          border: "1px solid var(--spark-border)",
                          background: "var(--spark-surface-2)",
                        }}
                      >
                        <img
                          src={profilePreview}
                          alt="Profile preview"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <button
                        type="button"
                        className="spark-btn-ghost text-xs !px-3 !py-1.5"
                        onClick={() => setProfileFile(null)}
                        disabled={isSaving || isUploading}
                      >
                        Remove
                      </button>
                    </div>
                  ) : null}
                  <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
                    Optional. Upload to update the user profile picture.
                  </p>
                </div>
              </div>

              <div className="spark-overlay-actions">
                <button
                  type="submit"
                  className="spark-overlay-action spark-overlay-action-primary"
                  disabled={isSaving || isUploading}
                >
                  {isSaving || isUploading ? "Saving…" : "Save changes"}
                </button>
                <button
                  type="button"
                  className="spark-overlay-action spark-overlay-action-cancel"
                  onClick={closeModal}
                  disabled={isSaving || isUploading}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </SparkOverlay>
      ) : null}

      {isPasswordModalOpen && passwordUser ? (
        <SparkOverlay
          onClose={closePasswordModal}
          saving={isChangingPassword}
          size="md"
          label="Change Password"
        >
          <div>
            <h3 className="font-bold text-lg mb-2" style={{ color: "var(--spark-text)" }}>
              Change Password
            </h3>
            <p className="text-sm mb-4" style={{ color: "var(--spark-text-secondary)" }}>
              Set a new password for {passwordUser.firstName}{" "}
              {passwordUser.lastName}.
            </p>

            <form
              className="space-y-4"
              onSubmit={handlePasswordSubmit(onSubmitPassword)}
            >
              <FormInputPassword
                control={passwordControl}
                name="password1"
                label="New Password"
                rules={{ required: "Password is required" }}
              />
              <FormInputPassword
                control={passwordControl}
                name="password2"
                label="Confirm Password"
                rules={{
                  required: "Confirm password is required",
                  validate: (value) =>
                    value === password1Value || "Passwords do not match",
                }}
              />

              <div className="spark-overlay-actions">
                <button
                  type="submit"
                  className="spark-overlay-action spark-overlay-action-primary"
                  disabled={isChangingPassword}
                >
                  {isChangingPassword ? "Updating…" : "Update Password"}
                </button>
                <button
                  type="button"
                  className="spark-overlay-action spark-overlay-action-cancel"
                  onClick={closePasswordModal}
                  disabled={isChangingPassword}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </SparkOverlay>
      ) : null}
    </Layout>
  );
};

export default UsersList;
